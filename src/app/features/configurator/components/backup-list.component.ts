import { DatePipe, formatDate } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  LOCALE_ID,
  output,
  signal,
  untracked,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  heroArchiveBox,
  heroArrowDownTray,
  heroArrowUturnLeft,
  heroChevronRight,
  heroClock,
  heroLockClosed,
  heroTrash,
} from '@ng-icons/heroicons/outline';
import { firstValueFrom } from 'rxjs';

import type { DashboardConfig } from '../../../core/models/dashboard.models';
import { ConfigExportService } from '../../../core/services/config-export.service';
import { DemoService } from '../../../core/services/demo.service';
import {
  ConfigWriteService,
  type BackupFailure,
  type BackupInfo,
  type ServerCapabilities,
} from '../../../core/services/config-write.service';
import { NotificationService } from '../../../core/services/notification.service';
import { YamlCodecService } from '../../../core/services/yaml-codec.service';
import { describeChanges, type ConfigChange } from '../config-diff';
import type { RestoredBackup } from '../configurator.store';
import { BackupChangesComponent } from './backup-changes.component';

/** A backup as read: its configuration, `null` when it is not valid, or `unreadable`. */
type Content = DashboardConfig | null | 'unreadable';

interface Row extends BackupInfo {
  /** `30 Dec 2026, 18:42:12`, which tells rows apart in the buttons' names. */
  readonly label: string;
  readonly ago: string;
  readonly summary: string;
  readonly changes: readonly ConfigChange[];
  readonly note: string | null;
}

const MINUTE = 60_000;
/** Above this many slots the meter would not fit beside its title, so it shows the count only. */
const MAX_SLOTS = 10;

/** How long ago, by calendar day once it is not today. */
function ago(createdAt: string, now: Date): string {
  const created = new Date(createdAt);
  const midnight = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(created)) / (24 * 60 * MINUTE));
  if (days === 1) return 'Yesterday';
  if (days > 1) return `${days} days ago`;

  const minutes = Math.floor((now.getTime() - created.getTime()) / MINUTE);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
}

/**
 * The server's dated backups. With the write token each one says how many differences it has with the
 * saved configuration, opens to list them, and can be restored into the draft, downloaded or deleted.
 * Without it the section asks for it in place.
 */
@Component({
  selector: 'app-backup-list',
  imports: [BackupChangesComponent, DatePipe, NgIcon],
  viewProviders: [
    provideIcons({
      heroArchiveBox,
      heroArrowDownTray,
      heroArrowUturnLeft,
      heroChevronRight,
      heroClock,
      heroLockClosed,
      heroTrash,
    }),
  ],
  templateUrl: 'backup-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class BackupListComponent {
  private readonly configWrite = inject(ConfigWriteService);
  private readonly configExport = inject(ConfigExportService);
  private readonly notifications = inject(NotificationService);
  private readonly yamlCodec = inject(YamlCodecService);
  private readonly injector = inject(Injector);
  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly isDemo = inject(DemoService).isDemo;

  /** `undefined` until the server has answered. */
  readonly capabilities = input.required<ServerCapabilities | undefined>();
  /** The saved configuration backups are compared with; `undefined` when there is no valid one. */
  readonly saved = input.required<DashboardConfig | undefined>();
  /** The id of the backup the draft was loaded from. */
  readonly inEditor = input<string | null>(null);
  /** Where "Backups to keep" is. */
  readonly retentionHref = input('');
  readonly retentionRequested = output<Event>();
  readonly restored = output<RestoredBackup & { readonly content: string }>();
  readonly deleted = output<void>();

  /** The token may arrive from Save: it is looked at again whenever the server is asked again. */
  protected readonly unlocked = linkedSignal({
    source: this.capabilities,
    computation: () => this.configWrite.hasToken(),
  });
  private readonly list = signal<readonly BackupInfo[] | null>(null);
  /** Backup files never change, so each one is read once. */
  private readonly contents = signal<ReadonlyMap<string, Content>>(new Map());
  /** `undefined` leaves the newest open, `null` none. */
  private readonly opened = signal<string | null | undefined>(undefined);
  protected readonly confirming = signal<string | null>(null);
  protected readonly token = signal('');

  protected readonly view = computed(() => {
    const server = this.capabilities();
    if (!server) return 'checking';
    if (!server.reachable) return 'unreachable';
    if (!server.write) return 'off';
    if (!server.hasBackups) return 'empty';
    if (!this.unlocked()) return 'locked';
    return this.list()?.length === 0 ? 'empty' : 'list';
  });

  protected readonly rows = computed<readonly Row[]>(() => {
    const saved = this.saved();
    const contents = this.contents();
    const now = new Date();

    return (this.list() ?? []).map((backup) => ({
      ...backup,
      label: formatDate(backup.createdAt, 'd MMM y, HH:mm:ss', this.locale),
      ago: ago(backup.createdAt, now),
      ...this.compare(saved, contents.get(backup.id)),
    }));
  });

  protected readonly openId = computed(() => {
    const opened = this.opened();
    return opened === undefined ? (this.rows()[0]?.id ?? null) : opened;
  });

  /** How full the retention is, or `null` when nothing limits it. */
  protected readonly meter = computed(() => {
    const keep = this.saved()?.settings.backups;
    const count = this.list()?.length;
    if (this.view() !== 'list' || !keep || count === undefined) return null;

    const slots = keep > MAX_SLOTS ? [] : Array.from({ length: keep }, (_, index) => index < count);
    return { text: `${count} of ${keep} kept`, slots };
  });

  protected readonly backupsOff = computed(() => this.saved()?.settings.backups === 0);

  constructor() {
    // A save or a deletion changes what the server holds, and a token may have arrived: follow.
    effect(() => {
      const server = this.capabilities();
      if (server?.reachable && server.write && server.hasBackups && this.unlocked()) {
        void untracked(() => this.load());
      }
    });
  }

  protected toggle(id: string): void {
    this.opened.set(this.openId() === id ? null : id);
  }

  protected unlock(event: Event): void {
    event.preventDefault();
    const token = this.token().trim();
    if (!token) return;

    this.token.set('');
    this.configWrite.setToken(token);
    this.unlocked.set(true);
  }

  protected async restore(backup: BackupInfo): Promise<void> {
    const result = await firstValueFrom(this.configWrite.readBackup(backup.id));
    if (result.status === 'ok') {
      this.restored.emit({ id: backup.id, createdAt: backup.createdAt, content: result.value });
    } else {
      this.fail(result);
    }
  }

  protected async download(id: string): Promise<void> {
    const result = await firstValueFrom(this.configWrite.readBackup(id));
    if (result.status === 'ok') this.configExport.download(result.value, id);
    else this.fail(result);
  }

  protected askToDelete(id: string): void {
    this.confirming.set(id);
    this.focusAfterRender(`[data-confirm="${id}"]`);
  }

  protected keep(id: string): void {
    this.confirming.set(null);
    this.focusAfterRender(`[data-delete="${id}"]`);
  }

  protected async remove(id: string): Promise<void> {
    const result = await firstValueFrom(this.configWrite.deleteBackup(id));
    this.confirming.set(null);
    if (result.status !== 'ok') {
      this.fail(result);
      return;
    }

    const list = this.list() ?? [];
    const index = list.findIndex((backup) => backup.id === id);
    const rest = list.filter((backup) => backup.id !== id);
    this.list.set(rest);
    const neighbour = rest[Math.min(index, rest.length - 1)];
    this.focusAfterRender(neighbour ? `[data-restore="${neighbour.id}"]` : 'h3');
    this.notifications.success('Backup deleted.');
    this.deleted.emit();
  }

  private compare(
    saved: DashboardConfig | undefined,
    content: Content | undefined,
  ): Pick<Row, 'summary' | 'changes' | 'note'> {
    const none = (summary: string, note: string) => ({ summary, note, changes: [] });
    if (content === 'unreadable') return none('', 'This backup could not be read.');
    if (content === null) return none('Not valid', 'This backup is not a valid configuration.');
    if (!saved) {
      return none(
        '',
        'The saved configuration cannot be read, so there is nothing to compare with.',
      );
    }
    if (content === undefined) return none('', 'Reading the backup…');

    // Restore keeps the retention, so it is not a difference.
    const changes = describeChanges(saved, {
      ...content,
      settings: { ...content.settings, backups: saved.settings.backups },
    });
    if (changes.length === 0) {
      return none('No changes', 'Restoring it would change nothing in the saved configuration.');
    }
    const summary = changes.length === 1 ? '1 change' : `${changes.length} changes`;
    return { summary, changes, note: null };
  }

  private async load(): Promise<void> {
    const result = await firstValueFrom(this.configWrite.listBackups());
    if (result.status !== 'ok') {
      this.fail(result);
      return;
    }
    this.list.set(result.value);

    const unread = result.value.filter((backup) => !this.contents().has(backup.id));
    await Promise.all(unread.map((backup) => this.read(backup.id)));
  }

  private async read(id: string): Promise<void> {
    const result = await firstValueFrom(this.configWrite.readBackup(id));
    let content: Content = 'unreadable';
    if (result.status === 'ok') {
      const parsed = this.yamlCodec.parse(result.value);
      content = parsed.success ? parsed.config : null;
    } else if (result.status === 'unauthorized') {
      this.fail(result);
      return;
    }
    this.contents.update((contents) => new Map(contents).set(id, content));
  }

  private fail(failure: BackupFailure): void {
    this.notifications.error(failure.message);
    if (failure.status === 'unauthorized') {
      this.list.set(null);
      this.unlocked.set(false);
    }
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
