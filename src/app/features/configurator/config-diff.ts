import type { DashboardConfig } from '../../core/models/dashboard.models';
import type { BackupContent } from './configurator.backups';
import type { ConfiguratorDraft } from './configurator.store';

/** One line of a comparison: `head` names what changes and `detail`, if any, says how. */
export interface ConfigChange {
  readonly kind: 'add' | 'remove' | 'change' | 'order';
  readonly head: string;
  readonly detail: string;
}

const COLLECTIONS = [
  ['categories', 'Categories', 'Category'],
  ['applications', 'Applications', 'Application'],
  ['bookmarks', 'Bookmarks', 'Bookmark'],
] as const;

/** `openNewTab` as `open new tab`. */
const toWords = (field: string): string =>
  field.replace(/[A-Z]/g, (capital) => ` ${capital.toLowerCase()}`);

/** Keys whose values differ. Both sides come out of the shared schema, so equal values serialize equally. */
function changedKeys<T extends object>(from: T, to: T): (keyof T & string)[] {
  const keys = new Set([...Object.keys(from), ...Object.keys(to)]) as Set<keyof T & string>;
  return [...keys].filter((key) => JSON.stringify(from[key]) !== JSON.stringify(to[key]));
}

function describeValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  return (Array.isArray(value) ? value.join(', ') : String(value)) || 'none';
}

function describeSection<T extends object>(head: string, from: T, to: T): ConfigChange[] {
  const fields = changedKeys(from, to).map(
    (key) => `${toWords(key)} (${describeValue(from[key])} → ${describeValue(to[key])})`,
  );
  return fields.length > 0 ? [{ kind: 'change', head, detail: fields.join(', ') }] : [];
}

/**
 * `config` with the retention of `from`. Restoring a backup never changes how many copies are kept: an
 * old file saying `backups: 1` must not delete the other copies on the next save.
 */
export function keepRetention<T extends ConfiguratorDraft>(config: T, from: ConfiguratorDraft): T {
  return { ...config, settings: { ...config.settings, backups: from.settings.backups } };
}

/** What restoring a backup would change in the saved configuration, or why that cannot be said. */
export interface BackupComparison {
  readonly summary: string;
  readonly changes: readonly ConfigChange[];
  readonly note: string | null;
}

export function compareBackup(
  saved: DashboardConfig | undefined,
  content: BackupContent | undefined,
): BackupComparison {
  const none = (summary: string, note: string) => ({ summary, note, changes: [] });
  if (content === 'unreadable') return none('', 'This backup could not be read.');
  if (content === null) return none('Not valid', 'This backup is not a valid configuration.');
  if (!saved) {
    return none('', 'The saved configuration cannot be read, so there is nothing to compare with.');
  }
  if (content === undefined) return none('', 'Reading the backup…');

  const changes = describeChanges(saved, keepRetention(content, saved));
  if (changes.length === 0) {
    return none('No changes', 'Restoring it would change nothing in the saved configuration.');
  }
  const summary = changes.length === 1 ? '1 change' : `${changes.length} changes`;
  return { summary, changes, note: null };
}

/**
 * What turns `from` into `to`. Items are matched by id, which comes from the name, so a renamed one
 * reads as removed and added.
 */
export function describeChanges(from: ConfiguratorDraft, to: ConfiguratorDraft): ConfigChange[] {
  const changes = [
    ...describeSection('Metadata:', from.metadata, to.metadata),
    ...describeSection('Settings:', from.settings, to.settings),
  ];

  for (const [collection, plural, singular] of COLLECTIONS) {
    const before: readonly { id: string; name: string }[] = from[collection];
    const after: readonly { id: string; name: string }[] = to[collection];
    const beforeById = new Map(before.map((item) => [item.id, item]));
    const afterIds = new Set(after.map((item) => item.id));
    const names = (items: readonly { name: string }[]) => items.map((item) => item.name).join(', ');

    const added = after.filter((item) => !beforeById.has(item.id));
    if (added.length > 0) changes.push({ kind: 'add', head: `${plural}:`, detail: names(added) });
    const removed = before.filter((item) => !afterIds.has(item.id));
    if (removed.length > 0) {
      changes.push({ kind: 'remove', head: `${plural}:`, detail: names(removed) });
    }
    for (const item of after) {
      const previous = beforeById.get(item.id);
      const fields = previous ? changedKeys(previous, item) : [];
      if (fields.length > 0) {
        changes.push({
          kind: 'change',
          head: `${singular} ${item.name}:`,
          detail: fields.map(toWords).join(', '),
        });
      }
    }
    const newOrder = after.filter((item) => beforeById.has(item.id)).map((item) => item.id);
    const oldOrder = before.filter((item) => afterIds.has(item.id)).map((item) => item.id);
    if (newOrder.join() !== oldOrder.join()) {
      changes.push({ kind: 'order', head: `Reorders ${collection}`, detail: '' });
    }
  }

  return changes;
}
