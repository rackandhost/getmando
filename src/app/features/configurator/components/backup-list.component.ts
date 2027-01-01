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

import type { DashboardConfig } from '../../../core/models/dashboard.models';
import { ConfigExportService } from '../../../core/services/config-export.service';
import type { BackupInfo, ServerCapabilities } from '../../../core/services/config-write.service';
import { DemoService } from '../../../core/services/demo.service';
import { compareBackup, type BackupComparison } from '../config-diff';
import { ConfiguratorBackups } from '../configurator.backups';
import type { RestoredBackup } from '../configurator.store';
import { BackupChangesComponent } from './backup-changes.component';

interface Row extends BackupInfo, BackupComparison {
  /** `30 Dec 2026, 18:42:12`, which tells rows apart in the buttons' names. */
  readonly label: string;
  readonly ago: string;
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
  // Its own instance: what the server holds is asked again on every visit to the page.
  providers: [ConfiguratorBackups],
  templateUrl: 'backup-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class BackupListComponent {
  private readonly backups = inject(ConfiguratorBackups);
  private readonly configExport = inject(ConfigExportService);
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
    if (this.backups.locked()) return 'locked';
    return this.backups.entries()?.length === 0 ? 'empty' : 'list';
  });

  protected readonly rows = computed<readonly Row[]>(() => {
    const saved = this.saved();
    const now = new Date();

    return (this.backups.entries() ?? []).map(({ content, ...backup }) => ({
      ...backup,
      label: formatDate(backup.createdAt, 'd MMM y, HH:mm:ss', this.locale),
      ago: ago(backup.createdAt, now),
      ...compareBackup(saved, content),
    }));
  });

  protected readonly openId = computed(() => {
    const opened = this.opened();
    return opened === undefined ? (this.rows()[0]?.id ?? null) : opened;
  });

  /** How full the retention is, or `null` when nothing limits it. */
  protected readonly meter = computed(() => {
    const keep = this.saved()?.settings.backups;
    const count = this.backups.entries()?.length;
    if (this.view() !== 'list' || !keep || count === undefined) return null;

    const slots = keep > MAX_SLOTS ? [] : Array.from({ length: keep }, (_, index) => index < count);
    return { text: `${count} of ${keep} kept`, slots };
  });

  protected readonly backupsOff = computed(() => this.saved()?.settings.backups === 0);

  constructor() {
    // A save or a deletion changes what the server holds, and a token may have arrived: follow.
    effect(() => {
      const server = this.capabilities();
      if (server?.reachable && server.write && server.hasBackups) {
        void untracked(() => this.backups.refresh());
      }
    });
  }

  protected toggle(id: string): void {
    const opening = this.openId() !== id;
    this.opened.set(opening ? id : null);
    if (opening) void this.backups.retry(id);
  }

  protected unlock(event: Event): void {
    event.preventDefault();
    const token = this.token().trim();
    if (!token) return;

    this.token.set('');
    void this.backups.unlock(token);
  }

  protected async restore({ id, createdAt }: BackupInfo): Promise<void> {
    const content = await this.backups.read(id);
    if (content !== undefined) this.restored.emit({ id, createdAt, content });
  }

  protected async download(id: string): Promise<void> {
    const content = await this.backups.read(id);
    if (content !== undefined) this.configExport.download(content, id);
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
    const index = this.rows().findIndex((backup) => backup.id === id);
    const removed = await this.backups.remove(id);
    this.confirming.set(null);
    if (!removed) return;

    const rest = this.rows();
    const neighbour = rest[Math.min(index, rest.length - 1)];
    this.focusAfterRender(neighbour ? `[data-restore="${neighbour.id}"]` : 'h3');
    this.deleted.emit();
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
