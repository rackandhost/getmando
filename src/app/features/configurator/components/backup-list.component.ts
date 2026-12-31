import { DatePipe } from '@angular/common';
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
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { heroClock } from '@ng-icons/heroicons/outline';
import { firstValueFrom } from 'rxjs';

import type { DashboardConfig } from '../../../core/models/dashboard.models';
import { ConfigExportService } from '../../../core/services/config-export.service';
import {
  ConfigWriteService,
  type BackupFailure,
  type BackupInfo,
  type ServerCapabilities,
} from '../../../core/services/config-write.service';
import { NotificationService } from '../../../core/services/notification.service';
import { YamlCodecService } from '../../../core/services/yaml-codec.service';
import { BackupChangesComponent } from './backup-changes.component';
import { TokenPromptComponent } from './token-prompt.component';

const ACTION =
  'flex h-11 items-center gap-2 rounded-[10px] border border-line-strong bg-surface-2 px-4 text-sm font-medium text-text transition-colors duration-200 hover:bg-line aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

/**
 * The server's dated backups: `Restore backup` opens the list, where each one can be compared with the
 * saved configuration, restored into the draft, downloaded or deleted. Every call needs the write token;
 * the page owns the single token prompt, so this asks for it through `promptRequested` and draws it only
 * while `promptOpen`.
 */
@Component({
  selector: 'app-backup-list',
  imports: [BackupChangesComponent, DatePipe, NgIcon, TokenPromptComponent],
  viewProviders: [provideIcons({ heroClock })],
  template: `
    <button
      #trigger
      [class]="action"
      type="button"
      [attr.aria-disabled]="unavailable() ? 'true' : null"
      [attr.aria-describedby]="unavailable() ? 'backups-unavailable-help' : null"
      (click)="open()"
    >
      <ng-icon aria-hidden="true" class="text-base" name="heroClock" />
      Restore backup
    </button>
    @if (unavailable(); as reason) {
      <p id="backups-unavailable-help" class="mt-2 text-[13px] text-muted">{{ reason }}</p>
    }

    @if (promptOpen()) {
      <app-token-prompt
        class="mt-4"
        confirmLabel="Save token & continue"
        (confirmed)="confirmToken($event)"
        (cancelled)="cancelToken()"
      />
    }

    @if (backups(); as list) {
      @if (list.length > 0) {
        <ul aria-label="Backups" class="mt-4 flex flex-col divide-y divide-line">
          @for (backup of list; track backup.id) {
            <li class="flex flex-wrap items-center justify-between gap-3 py-3">
              <div class="min-w-0">
                <p class="text-sm font-medium text-text">
                  {{ backup.createdAt | date: 'medium' }}
                </p>
                <p class="font-mono text-xs break-all text-muted">{{ backup.id }}</p>
              </div>
              <div class="flex flex-wrap gap-2.5">
                @if (confirming() === backup.id) {
                  <button
                    [class]="action"
                    type="button"
                    [attr.data-confirm]="backup.id"
                    [attr.aria-label]="'Confirm deleting ' + backup.id"
                    (click)="remove(backup.id)"
                  >
                    Confirm delete
                  </button>
                  <button [class]="action" type="button" (click)="keep(backup.id)">Cancel</button>
                } @else {
                  <button
                    [class]="action"
                    type="button"
                    [attr.aria-controls]="
                      compared()?.id === backup.id ? 'backup-changes-' + backup.id : null
                    "
                    [attr.aria-expanded]="compared()?.id === backup.id"
                    [attr.aria-label]="'Changes in ' + backup.id"
                    (click)="toggleChanges(backup.id)"
                  >
                    Changes
                  </button>
                  <button
                    [class]="action"
                    type="button"
                    [attr.data-restore]="backup.id"
                    [attr.aria-label]="'Restore ' + backup.id"
                    (click)="restore(backup.id)"
                  >
                    Restore
                  </button>
                  <button
                    [class]="action"
                    type="button"
                    [attr.aria-label]="'Download ' + backup.id"
                    (click)="download(backup.id)"
                  >
                    Download
                  </button>
                  <button
                    [class]="action"
                    type="button"
                    [attr.data-delete]="backup.id"
                    [attr.aria-label]="'Delete ' + backup.id"
                    (click)="askToDelete(backup.id)"
                  >
                    Delete
                  </button>
                }
              </div>
              @if (compared(); as comparison) {
                @if (comparison.id === backup.id) {
                  <app-backup-changes
                    [id]="'backup-changes-' + backup.id"
                    [saved]="saved()"
                    [backup]="comparison.config"
                  />
                }
              }
            </li>
          }
        </ul>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class BackupListComponent {
  private readonly configWrite = inject(ConfigWriteService);
  private readonly configExport = inject(ConfigExportService);
  private readonly notifications = inject(NotificationService);
  private readonly yamlCodec = inject(YamlCodecService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');

  /** `undefined` until the server has answered. */
  readonly capabilities = input.required<ServerCapabilities | undefined>();
  readonly promptOpen = input.required<boolean>();
  /** The saved configuration backups are compared with; `undefined` when there is no valid one. */
  readonly saved = input.required<DashboardConfig | undefined>();
  /** The YAML of the backup chosen to be restored. */
  readonly restored = output<string>();
  readonly deleted = output<void>();
  readonly promptRequested = output<void>();
  readonly promptClosed = output<void>();

  protected readonly action = ACTION;
  /** `null` while the list is closed. */
  protected readonly backups = signal<readonly BackupInfo[] | null>(null);
  protected readonly confirming = signal<string | null>(null);
  /** The one backup whose changes are shown: `config` is `undefined` while read and `null` if invalid. */
  protected readonly compared = signal<{
    readonly id: string;
    readonly config?: DashboardConfig | null;
  } | null>(null);

  /** Why there is nothing to restore from, or `null` when there is. */
  protected readonly unavailable = computed(() => {
    const server = this.capabilities();
    if (!server) return 'Checking the server…';
    if (!server.reachable) return 'The server cannot be reached.';
    if (!server.write) return 'Restoring needs CONFIG_WRITE_TOKEN on the server.';
    return server.hasBackups ? null : 'No backups yet';
  });

  constructor() {
    // A save or a deletion changes what the server holds: an open list follows.
    effect(() => {
      this.capabilities();
      if (untracked(this.backups)) void untracked(() => this.load());
    });
  }

  protected async open(): Promise<void> {
    if (this.unavailable()) return;
    if (!this.configWrite.hasToken()) {
      this.promptRequested.emit();
      return;
    }
    await this.load();
  }

  protected async confirmToken(token: string): Promise<void> {
    this.configWrite.setToken(token);
    this.promptClosed.emit();
    await this.load();
  }

  protected cancelToken(): void {
    this.promptClosed.emit();
    this.trigger().nativeElement.focus();
  }

  protected async toggleChanges(id: string): Promise<void> {
    if (this.compared()?.id === id) {
      this.compared.set(null);
      return;
    }

    this.compared.set({ id });
    const result = await firstValueFrom(this.configWrite.readBackup(id));
    // Another row may have been opened, or this one closed, meanwhile.
    if (this.compared()?.id !== id) return;
    if (result.status !== 'ok') {
      this.compared.set(null);
      this.fail(result);
      return;
    }
    const parsed = this.yamlCodec.parse(result.value);
    this.compared.set({ id, config: parsed.success ? parsed.config : null });
  }

  protected async restore(id: string): Promise<void> {
    const result = await firstValueFrom(this.configWrite.readBackup(id));
    if (result.status === 'ok') this.restored.emit(result.value);
    else this.fail(result);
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

    const list = this.backups() ?? [];
    const index = list.findIndex((backup) => backup.id === id);
    const rest = list.filter((backup) => backup.id !== id);
    this.backups.set(rest);
    const neighbour = rest[Math.min(index, rest.length - 1)];
    if (neighbour) this.focusAfterRender(`[data-restore="${neighbour.id}"]`);
    else this.trigger().nativeElement.focus();
    this.notifications.success('Backup deleted.');
    this.deleted.emit();
  }

  private async load(): Promise<void> {
    const result = await firstValueFrom(this.configWrite.listBackups());
    if (result.status === 'ok') this.backups.set(result.value);
    else this.fail(result);
  }

  private fail(failure: BackupFailure): void {
    this.notifications.error(failure.message);
    if (failure.status === 'unauthorized') {
      this.backups.set(null);
      this.promptRequested.emit();
    }
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
