import type { DashboardConfig } from '../../core/models/dashboard.models';

const COLLECTIONS = [
  ['categories', 'category'],
  ['applications', 'application'],
  ['bookmarks', 'bookmark'],
] as const;

/** `openNewTab` as `open new tab`. */
const toWords = (field: string): string =>
  field.replace(/[A-Z]/g, (capital) => ` ${capital.toLowerCase()}`);

/** Keys whose values differ. Both sides come out of the shared schema, so equal values serialize equally. */
function changedKeys<T extends object>(saved: T, backup: T): (keyof T & string)[] {
  const keys = new Set([...Object.keys(saved), ...Object.keys(backup)]) as Set<keyof T & string>;
  return [...keys].filter((key) => JSON.stringify(saved[key]) !== JSON.stringify(backup[key]));
}

function describeValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  return (Array.isArray(value) ? value.join(', ') : String(value)) || 'none';
}

function describeSection<T extends object>(section: string, saved: T, backup: T): string[] {
  const fields = changedKeys(saved, backup).map(
    (key) => `${toWords(key)} (${describeValue(saved[key])} → ${describeValue(backup[key])})`,
  );
  return fields.length > 0 ? [`Changes ${section}: ${fields.join(', ')}`] : [];
}

/**
 * What restoring `backup` over `saved` would change, one line each. Items are matched by id, which comes
 * from the name, so a renamed one reads as removed and added. The retention is left out: Restore keeps it.
 */
export function describeChanges(saved: DashboardConfig, backup: DashboardConfig): string[] {
  const lines = [
    ...describeSection('metadata', saved.metadata, backup.metadata),
    ...describeSection('settings', saved.settings, {
      ...backup.settings,
      backups: saved.settings.backups,
    }),
  ];

  for (const [collection, singular] of COLLECTIONS) {
    const current: readonly { id: string; name: string }[] = saved[collection];
    const kept: readonly { id: string; name: string }[] = backup[collection];
    const currentById = new Map(current.map((item) => [item.id, item]));
    const keptIds = new Set(kept.map((item) => item.id));

    const added = kept.filter((item) => !currentById.has(item.id));
    if (added.length > 0) {
      lines.push(`Adds ${collection}: ${added.map((item) => item.name).join(', ')}`);
    }
    const removed = current.filter((item) => !keptIds.has(item.id));
    if (removed.length > 0) {
      lines.push(`Removes ${collection}: ${removed.map((item) => item.name).join(', ')}`);
    }
    for (const item of kept) {
      const before = currentById.get(item.id);
      const fields = before ? changedKeys(before, item) : [];
      if (fields.length > 0) {
        lines.push(`Changes ${singular} ${item.name}: ${fields.map(toWords).join(', ')}`);
      }
    }
    const keptOrder = kept.filter((item) => currentById.has(item.id)).map((item) => item.id);
    const currentOrder = current.filter((item) => keptIds.has(item.id)).map((item) => item.id);
    if (keptOrder.join() !== currentOrder.join()) lines.push(`Reorders ${collection}`);
  }

  return lines;
}
