import { DatePipe, DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { heroCheck } from '@ng-icons/heroicons/outline';

import { METRICS_SOURCE } from '../../../core/scroll/metrics-source';
import type { RestoredBackup } from '../configurator.store';
import { TokenPromptComponent } from './token-prompt.component';

/**
 * The configurator's only Save, stuck 20 px above the bottom of the viewport, where the vertical rail ends.
 * It is the last child of the sections' column, so at the end of the page it sits in flow and needs no
 * reserved space. While mounted, the document's `scroll-padding-bottom` is the height it covers, so a
 * focused field is scrolled above it.
 */
@Component({
  selector: 'app-save-bar',
  imports: [DatePipe, NgIcon, TokenPromptComponent],
  viewProviders: [provideIcons({ heroCheck })],
  template: `
    <div
      class="glass-chrome rounded-[18px] py-3 pr-3 pl-[18px] shadow-[var(--glass-shadow),0_18px_40px_rgba(0,0,0,0.28)]! max-[601px]:py-2.5 max-[601px]:pr-2.5 max-[601px]:pl-3.5"
    >
      @if (conflict()) {
        <div class="mb-3 border-b border-line pt-1 pb-3.5" role="alert">
          <p class="text-sm font-semibold text-text">
            Not saved: the configuration on the server is not the one you loaded.
          </p>
          <p class="text-xs text-muted">Loading it discards your edits. {{ overwriteEffect() }}</p>
          <div class="mt-2.5 flex flex-wrap gap-2.5">
            <button
              class="flex h-11 items-center rounded-[10px] bg-accent px-4 text-sm font-semibold text-accent-ink transition-[filter] duration-200 hover:brightness-110"
              type="button"
              (click)="loadServer.emit(); saveButton.focus()"
            >
              Load the server version
            </button>
            <button
              class="flex h-11 items-center rounded-[10px] border border-line-strong px-3.5 text-sm font-medium text-text transition-colors duration-200 hover:bg-surface-2"
              type="button"
              (click)="saveButton.focus(); overwrite.emit()"
            >
              Overwrite
            </button>
          </div>
        </div>
      }
      @if (tokenNeeded()) {
        <app-token-prompt
          class="mb-3 border-b border-line pt-1 pb-3.5"
          confirmLabel="Save token & save"
          [busy]="saving()"
          (confirmed)="confirmToken.emit($event)"
          (cancelled)="cancel()"
        />
      }
      <div class="flex items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-3" role="status">
          <span aria-hidden="true" class="relative size-2 shrink-0">
            @if (dirty()) {
              <span
                class="absolute inset-0 animate-[mando-pulse_2.2s_ease-out_infinite] rounded-full bg-accent motion-reduce:hidden"
              ></span>
            }
            <span
              class="absolute inset-0 rounded-full"
              [class]="dirty() ? 'bg-accent' : justSaved() ? 'bg-up' : 'bg-muted'"
            ></span>
          </span>
          <span class="flex min-w-0 flex-col gap-px">
            <span class="text-sm font-semibold text-text">{{ title() }}</span>
            @if (writeEnabled()) {
              <span class="text-xs text-muted max-[481px]:hidden">
                @if (restoredFrom(); as backup) {
                  From {{ backup.createdAt | date: 'd MMM y, HH:mm' }} · Save to apply it, or
                  Discard to go back
                } @else {
                  {{ detail() }}
                }
              </span>
            } @else {
              <span class="text-xs text-muted" id="save-unavailable-help">
                Save is off: there is no
                <span class="font-mono break-all text-text">CONFIG_WRITE_TOKEN</span> on the server.
                Set it and restart to save from here; Copy and Download still work.
              </span>
            }
          </span>
        </div>
        <div class="flex shrink-0 items-center gap-1.5">
          @if (dirty()) {
            <button
              class="h-11 rounded-[10px] px-3.5 text-sm font-medium text-muted transition-colors duration-200 hover:text-text max-[601px]:px-2.5"
              type="button"
              (click)="discard.emit(); saveButton.focus()"
            >
              Discard
            </button>
          }
          <button
            #saveButton
            class="flex h-11 items-center gap-2 rounded-[10px] bg-accent px-5 text-sm font-semibold text-accent-ink transition-[filter] duration-200 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:cursor-not-allowed aria-disabled:opacity-55 aria-disabled:hover:brightness-100"
            id="configurator-save"
            type="button"
            [attr.aria-describedby]="writeEnabled() ? null : 'save-unavailable-help'"
            [attr.aria-disabled]="dirty() ? null : 'true'"
            [disabled]="saving() || !writeEnabled()"
            (click)="dirty() && save.emit()"
          >
            <ng-icon aria-hidden="true" class="text-base" name="heroCheck" />
            Save
          </button>
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'sticky bottom-5 z-30 block' },
})
export class SaveBarComponent {
  readonly dirty = input.required<boolean>();
  readonly writeEnabled = input.required<boolean>();
  readonly saving = input.required<boolean>();
  readonly tokenNeeded = input.required<boolean>();
  /** Differences with the saved configuration; 0 when they cannot be counted. */
  readonly changes = input(0);
  readonly justSaved = input(false);
  readonly restoredFrom = input<RestoredBackup | null>(null);
  /** Whether the next save keeps the current file as a backup. */
  readonly makesBackup = input(false);
  /** Set when a save was refused; `version` is `null` when the server's file is gone. */
  readonly conflict = input<{ readonly version: string | null } | null>(null);
  /** Whether a save keeps the file it replaces. */
  readonly keepsBackups = input(true);
  /** In the public demo saves stay in the browser, and the texts say so. */
  readonly demo = input(false);
  readonly save = output<void>();
  readonly discard = output<void>();
  readonly confirmToken = output<string>();
  readonly cancelToken = output<void>();
  readonly loadServer = output<void>();
  readonly overwrite = output<void>();

  protected readonly overwriteEffect = computed(() => {
    if (this.conflict()?.version === null) return 'Overwriting creates the file again.';
    return this.keepsBackups()
      ? 'If you overwrite it, that version is kept as a backup.'
      : 'If you overwrite it, that version is lost: no backups are kept.';
  });

  protected readonly title = computed(() => {
    if (this.restoredFrom()) return 'Backup loaded into the editor';
    if (!this.dirty()) return this.justSaved() ? 'Saved' : 'No unsaved changes';
    const count = this.changes();
    if (count === 0) return 'Unsaved changes';
    return count === 1 ? '1 unsaved change' : `${count} unsaved changes`;
  });

  protected readonly detail = computed(() => {
    const demo = this.demo();
    if (this.dirty()) {
      if (this.makesBackup()) {
        return `Saving keeps the current ${demo ? 'version' : 'file'} as a backup`;
      }
      return demo ? 'Nothing is kept until you save' : 'Nothing reaches the server until you save';
    }
    if (!this.justSaved()) {
      return `Everything matches ${demo ? 'what this browser has saved' : 'dashboard.yaml'}`;
    }
    if (this.makesBackup()) return 'The previous version is now the latest backup';
    return demo ? 'Saved in this browser' : 'dashboard.yaml is up to date';
  });

  private readonly saveButton = viewChild.required<ElementRef<HTMLButtonElement>>('saveButton');

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const document = inject(DOCUMENT);
    const root = document.documentElement;
    const stop = inject(METRICS_SOURCE).observeSize(host, () => {
      const gap = parseFloat(document.defaultView?.getComputedStyle(host).bottom ?? '') || 0;
      root.style.scrollPaddingBottom = `${host.offsetHeight + gap}px`;
    });

    inject(DestroyRef).onDestroy(() => {
      stop();
      root.style.removeProperty('scroll-padding-bottom');
    });
  }

  protected cancel(): void {
    this.cancelToken.emit();
    this.saveButton().nativeElement.focus();
  }
}
