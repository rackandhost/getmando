import { DOCUMENT, formatDate } from '@angular/common';
import { computed, DestroyRef, inject, Injectable, LOCALE_ID, signal } from '@angular/core';

import {
  Bookmark,
  Category,
  DashboardConfig,
  DashboardConfigSchema,
  DashboardSettingsSchema,
  DEFAULT_DASHBOARD_CONFIG,
  DashboardMetadata,
  DashboardSettings,
  SelfhostedApp,
} from '../../core/models/dashboard.models';
import { NotificationService } from '../../core/services/notification.service';
import { ParseError } from '../../core/services/yaml-parser.service';
import { YamlCodecService } from '../../core/services/yaml-codec.service';
import {
  type MountedConfigResult,
  YamlLoaderService,
} from '../../core/services/yaml-loader.service';

import { describeChanges, keepRetention } from './config-diff';

export interface ConfiguratorDraft {
  readonly metadata: DashboardMetadata;
  readonly categories: readonly Category[];
  readonly applications: readonly SelfhostedApp[];
  readonly bookmarks: readonly Bookmark[];
  readonly settings: DashboardSettings;
}

const COMBINING_MARKS_PATTERN = /[\u0300-\u036f]/g;
const UNSUPPORTED_ID_CHARACTERS_PATTERN = /[^a-z0-9\s-]/g;
const ID_SEPARATORS_PATTERN = /[\s-]+/g;
const ITEMS_PER_ROW_SCHEMA = DashboardSettingsSchema.shape.itemsPerRow;

export interface RestoredBackup {
  readonly id: string;
  readonly createdAt: string;
}

/** What the server's file has to be for this result's draft to replace it (see `ConfigWriteService.save`). */
function findBaseVersion(result: MountedConfigResult | undefined): string | null | undefined {
  return result?.status === 'valid' || result?.status === 'invalid' ? result.version : null;
}

export function normalizeNameToId(name: string): string {
  return name
    .normalize('NFD')
    .replace(COMBINING_MARKS_PATTERN, '')
    .toLowerCase()
    .replace(UNSUPPORTED_ID_CHARACTERS_PATTERN, '')
    .trim()
    .replace(ID_SEPARATORS_PATTERN, '-');
}

/** `prefix-N` for a new item: IDs are unique across the whole dashboard, and deleting leaves gaps. */
function freeId(draft: ConfiguratorDraft, prefix: string, size: number): string {
  const used = new Set(
    [...draft.categories, ...draft.applications, ...draft.bookmarks].map(({ id }) => id),
  );
  let number = size + 1;
  while (used.has(`${prefix}-${number}`)) number++;
  return `${prefix}-${number}`;
}

function cloneConfig(config: ConfiguratorDraft): ConfiguratorDraft {
  return {
    metadata: { ...config.metadata },
    categories: config.categories.map((category) => ({ ...category })),
    applications: config.applications.map((application) => ({
      ...application,
      icon: { ...application.icon },
      tags: [...application.tags],
    })),
    bookmarks: config.bookmarks.map((bookmark) => ({
      ...bookmark,
      icon: { ...bookmark.icon },
      tags: [...bookmark.tags],
    })),
    settings: { ...config.settings, searchEngines: [...config.settings.searchEngines] },
  };
}

/**
 * A loaded config whose background image exactly matches DashboardSettingsSchema's default was
 * never actually overridden — it just came back defaulted because the source YAML omitted the
 * key (see DashboardSettingsSchema). Blanking it here keeps the field's meaning in the editor
 * consistent with createEmptyDraft() below: blank means "no override, use the built-in default".
 */
function blankDefaultBackgroundImages(config: DashboardConfig): DashboardConfig {
  const defaults = DEFAULT_DASHBOARD_CONFIG.settings;
  return {
    ...config,
    settings: {
      ...config.settings,
      lightBackgroundImage:
        config.settings.lightBackgroundImage === defaults.lightBackgroundImage
          ? ''
          : config.settings.lightBackgroundImage,
      darkBackgroundImage:
        config.settings.darkBackgroundImage === defaults.darkBackgroundImage
          ? ''
          : config.settings.darkBackgroundImage,
    },
  };
}

function createEmptyDraft(): ConfiguratorDraft {
  const draft = cloneConfig(DEFAULT_DASHBOARD_CONFIG);
  return {
    ...draft,
    categories: [],
    applications: [],
    bookmarks: [],
    settings: { ...draft.settings, lightBackgroundImage: '', darkBackgroundImage: '' },
  };
}

function toParseErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): ParseError[] {
  return issues.map((issue) => ({
    path: issue.path.map(String),
    message: issue.message,
  }));
}

/** Holds the browser-only configuration draft until it passes the shared schema boundary. */
@Injectable()
export class ConfiguratorStore {
  private readonly yamlLoader = inject(YamlLoaderService);
  private readonly yamlCodec = inject(YamlCodecService);
  private readonly notifications = inject(NotificationService);
  private readonly locale = inject(LOCALE_ID);
  private readonly draftState = signal<ConfiguratorDraft>(createEmptyDraft());
  private readonly dirtyState = signal(false);
  private readonly validationErrorState = signal<readonly ParseError[]>([]);

  readonly draft = this.draftState.asReadonly();
  readonly isDirty = this.dirtyState.asReadonly();
  readonly validationErrors = this.validationErrorState.asReadonly();
  /** What is on the server, when it is a valid configuration. */
  readonly savedConfig = computed(() => {
    const result = this.yamlLoader.mountedConfigResult();
    return result?.status === 'valid' ? result.config : undefined;
  });
  readonly canReloadSavedConfig = computed(() => this.savedConfig() !== undefined);
  /** How many lines of difference the draft has with the saved configuration; 0 without one. */
  readonly unsavedCount = computed(() => {
    const saved = this.savedConfig();
    return saved && this.isDirty()
      ? describeChanges(blankDefaultBackgroundImages(saved), this.draft()).length
      : 0;
  });
  /** The backup the draft was loaded from, until it is saved or thrown away. */
  readonly restoredFrom = signal<RestoredBackup | null>(null);
  /** The draft was just saved and nothing has touched it since. */
  readonly justSaved = signal(false);
  /** The last save was refused because the server's file had changed; `version` is the new one. */
  readonly conflict = signal<{ readonly version: string | null } | null>(null);
  private draftBaseVersion?: string | null;
  /**
   * The applications of the category being renamed. While its name is typed the ID passes through
   * empty and other categories' IDs, so it cannot find them again. Valid until another edit.
   */
  private categoryRename?: {
    readonly draft: ConfiguratorDraft;
    readonly index: number;
    readonly members: ReadonlySet<number>;
  };

  constructor() {
    // The draft starts from the saved configuration when there is a valid one, and empty otherwise.
    this.applySavedConfig();

    // Here and not in the page: the draft outlives it, so a reload from the dashboard loses it too.
    const view = inject(DOCUMENT).defaultView;
    const warn = (event: BeforeUnloadEvent) => {
      if (this.isDirty()) event.preventDefault();
    };
    view?.addEventListener('beforeunload', warn);
    inject(DestroyRef).onDestroy(() => view?.removeEventListener('beforeunload', warn));
  }

  startEmpty(): void {
    this.draftState.set(createEmptyDraft());
    this.validationErrorState.set([]);
    // Replacing a saved configuration with nothing is a change; on a first run there is nothing to lose.
    this.touch(this.canReloadSavedConfig());
    this.restoredFrom.set(null);
    this.notifications.success('Started a new empty configuration draft.');
  }

  /** Throws the unsaved changes away: back to the saved configuration, or to an empty first draft. */
  discard(): void {
    if (this.applySavedConfig()) return;

    this.draftState.set(createEmptyDraft());
    this.validationErrorState.set([]);
    this.touch(false);
    this.restoredFrom.set(null);
  }

  reloadSavedConfig(): void {
    if (this.applySavedConfig()) {
      this.notifications.success('Reloaded the saved configuration.');
    }
  }

  /** The version of the file the draft was made from, which a save may replace. */
  get baseVersion(): string | null | undefined {
    return this.draftBaseVersion;
  }

  /** The draft now replaces `version`: after a save, or when the user chooses to overwrite it. */
  rebase(version: string | null | undefined): void {
    this.draftBaseVersion = version;
    this.conflict.set(null);
  }

  private applySavedConfig(): boolean {
    const mountedConfig = this.yamlLoader.mountedConfigResult();
    this.rebase(findBaseVersion(mountedConfig));
    if (mountedConfig?.status !== 'valid') return false;

    this.draftState.set(cloneConfig(blankDefaultBackgroundImages(mountedConfig.config)));
    this.validationErrorState.set([]);
    this.touch(false);
    this.restoredFrom.set(null);
    return true;
  }

  importLocalYaml(content: string): void {
    const config = this.parseYaml(
      content,
      'The imported YAML file is invalid. Fix the errors below.',
    );
    if (!config) return;

    this.replaceDraft(config);
    this.notifications.success('Imported the local YAML file into the draft.');
  }

  /** Loads a backup into the draft, which keeps its own retention. */
  restoreBackup(content: string, from: RestoredBackup): void {
    const config = this.parseYaml(content, 'The backup is invalid. The errors are listed below.');
    if (!config) return;

    this.replaceDraft(keepRetention(config, this.draftState()));
    this.restoredFrom.set(from);
    const date = formatDate(from.createdAt, 'd MMM y, HH:mm', this.locale);
    this.notifications.info(`Backup from ${date} loaded into the editor. Save to apply it.`);
  }

  private parseYaml(content: string, failure: string): DashboardConfig | undefined {
    const result = this.yamlCodec.parse(content);
    if (result.success) return blankDefaultBackgroundImages(result.config);

    this.validationErrorState.set(result.errors);
    this.notifications.error(failure);
    return undefined;
  }

  replaceDraft(draft: ConfiguratorDraft): void {
    this.draftState.set(cloneConfig(draft));
    this.validationErrorState.set([]);
    this.touch(true);
    this.restoredFrom.set(null);
  }

  updateMetadata(metadata: Partial<DashboardMetadata>): void {
    this.updateDraft((draft) => ({ ...draft, metadata: { ...draft.metadata, ...metadata } }));
  }

  /**
   * Items per row is only used by the horizontal layout, and its field is disabled with the vertical one,
   * so a value that is not valid cannot be corrected there: choosing the vertical layout replaces it with
   * the default, which the draft then keeps and exports.
   */
  updateSettings(settings: Partial<DashboardSettings>): void {
    const next = { ...this.draftState().settings, ...settings };
    const useDefault =
      next.layout === 'vertical' && !ITEMS_PER_ROW_SCHEMA.safeParse(next.itemsPerRow).success;
    const defaultItemsPerRow = DEFAULT_DASHBOARD_CONFIG.settings.itemsPerRow;

    this.updateDraft((draft) => ({
      ...draft,
      settings: {
        ...draft.settings,
        ...settings,
        ...(useDefault ? { itemsPerRow: defaultItemsPerRow } : {}),
      },
    }));

    if (useDefault) {
      this.notifications.info(
        `Items per row was not valid, so ${defaultItemsPerRow} is used with the vertical layout.`,
      );
    }
  }

  addCategory(): void {
    this.updateDraft((draft) => ({
      ...draft,
      categories: [
        ...draft.categories,
        { id: freeId(draft, 'category', draft.categories.length), name: 'New category' },
      ],
    }));
  }

  addApplication(): void {
    this.updateDraft((draft) => ({
      ...draft,
      applications: [
        ...draft.applications,
        {
          id: freeId(draft, 'application', draft.applications.length),
          name: 'New application',
          description: '',
          url: 'https://example.com',
          icon: { type: 'initials', value: 'NA' },
          category: draft.categories[0]?.id ?? '',
          openNewTab: true,
          tags: [],
          favorite: false,
          healthCheck: false,
        },
      ],
    }));
  }

  addBookmark(): void {
    this.updateDraft((draft) => ({
      ...draft,
      bookmarks: [
        ...draft.bookmarks,
        {
          id: freeId(draft, 'bookmark', draft.bookmarks.length),
          name: 'New bookmark',
          description: '',
          url: 'https://example.com',
          icon: { type: 'initials', value: 'NB' },
          openNewTab: true,
          tags: [],
        },
      ],
    }));
  }

  updateCategory(index: number, changes: Partial<Category>): void {
    const before = this.draftState();
    const rename = this.categoryRename;
    const members =
      rename?.draft === before && rename.index === index
        ? rename.members
        : this.findMembers(before, index);

    this.updateCollection('categories', index, changes);
    this.draftState.update((draft) => ({
      ...draft,
      applications: draft.applications.map((application, applicationIndex) =>
        members.has(applicationIndex)
          ? { ...application, category: draft.categories[index].id }
          : application,
      ),
    }));
    this.categoryRename = { draft: this.draftState(), index, members };
  }

  /** None when another category has the same ID: its applications cannot be told apart. */
  private findMembers(draft: ConfiguratorDraft, index: number): ReadonlySet<number> {
    const id = draft.categories[index]?.id;
    const shared = draft.categories.some(
      (category, other) => other !== index && category.id === id,
    );
    if (id === undefined || shared) return new Set();

    return new Set(
      draft.applications.flatMap((application, applicationIndex) =>
        application.category === id ? [applicationIndex] : [],
      ),
    );
  }

  updateApplication(index: number, changes: Partial<SelfhostedApp>): void {
    this.updateCollection('applications', index, changes);
  }

  updateBookmark(index: number, changes: Partial<Bookmark>): void {
    this.updateCollection('bookmarks', index, changes);
  }

  removeCategory(index: number): void {
    this.removeCollectionItem('categories', index);
  }

  removeApplication(index: number): void {
    this.removeCollectionItem('applications', index);
  }

  removeBookmark(index: number): void {
    this.removeCollectionItem('bookmarks', index);
  }

  moveCategory(from: number, to: number): void {
    this.moveCollectionItem('categories', from, to);
  }

  moveApplication(from: number, to: number): void {
    this.moveCollectionItem('applications', from, to);
  }

  moveBookmark(from: number, to: number): void {
    this.moveCollectionItem('bookmarks', from, to);
  }

  validate(): boolean {
    return this.toDashboardConfig() !== undefined;
  }

  /** Marks the current draft as persisted (e.g. after a successful "Save to server"). */
  markSaved(): void {
    this.touch(false);
    this.justSaved.set(true);
    this.restoredFrom.set(null);
  }

  private touch(dirty: boolean): void {
    this.dirtyState.set(dirty);
    this.justSaved.set(false);
  }

  /** Surfaces a server-side validation rejection through the same error summary as a local one. */
  reportServerValidationErrors(errors: readonly ParseError[]): void {
    this.validationErrorState.set(errors);
  }

  private updateDraft(update: (draft: ConfiguratorDraft) => ConfiguratorDraft): void {
    this.draftState.update((draft) => update(cloneConfig(draft)));
    this.validationErrorState.set([]);
    this.touch(true);
  }

  toDashboardConfig(): DashboardConfig | undefined {
    const result = DashboardConfigSchema.safeParse(this.toSchemaInput(this.draftState()));
    if (!result.success) {
      this.validationErrorState.set(toParseErrors(result.error.issues));
      return undefined;
    }

    this.validationErrorState.set([]);
    return result.data;
  }

  private updateCollection<Collection extends 'categories' | 'applications' | 'bookmarks'>(
    collection: Collection,
    index: number,
    changes: Partial<ConfiguratorDraft[Collection][number]>,
  ): void {
    this.updateDraft((draft) => ({
      ...draft,
      [collection]: draft[collection].map((item, itemIndex) =>
        itemIndex === index
          ? {
              ...item,
              ...changes,
              ...(typeof changes.name === 'string' ? { id: normalizeNameToId(changes.name) } : {}),
            }
          : item,
      ),
    }));
  }

  private removeCollectionItem<Collection extends 'categories' | 'applications' | 'bookmarks'>(
    collection: Collection,
    index: number,
  ): void {
    this.updateDraft((draft) => ({
      ...draft,
      [collection]: draft[collection].filter((_, itemIndex) => itemIndex !== index),
    }));
  }

  private toSchemaInput(draft: ConfiguratorDraft): unknown {
    return cloneConfig(draft);
  }

  private moveCollectionItem<Collection extends 'categories' | 'applications' | 'bookmarks'>(
    collection: Collection,
    from: number,
    to: number,
  ): void {
    this.updateDraft((draft) => {
      const items = [...draft[collection]];
      if (from < 0 || to < 0 || from >= items.length || to >= items.length) return draft;

      const [item] = items.splice(from, 1);
      items.splice(to, 0, item);
      return { ...draft, [collection]: items };
    });
  }
}
