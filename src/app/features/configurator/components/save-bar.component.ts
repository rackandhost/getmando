import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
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
import { TokenPromptComponent } from './token-prompt.component';

/**
 * The configurator's only Save, stuck 20 px above the bottom of the viewport, where the vertical rail ends.
 * It is the last child of the sections' column, so at the end of the page it sits in flow and needs no
 * reserved space. While mounted, the document's `scroll-padding-bottom` is the height it covers, so a
 * focused field is scrolled above it.
 */
@Component({
  selector: 'app-save-bar',
  imports: [NgIcon, TokenPromptComponent],
  viewProviders: [provideIcons({ heroCheck })],
  template: `
    <div class="glass-chrome rounded-2xl px-4 py-3">
      @if (tokenNeeded()) {
        <app-token-prompt
          class="mb-3 border-b border-line pb-3"
          confirmLabel="Save token & save"
          [busy]="saving()"
          (confirmed)="confirmToken.emit($event)"
          (cancelled)="cancel()"
        />
      }
      <div class="flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-[13px] font-medium text-text" role="status">
            {{ dirty() ? 'Unsaved changes' : 'No unsaved changes' }}
          </p>
          @if (!writeEnabled()) {
            <p id="save-unavailable-help" class="text-[13px] text-muted">
              Save is off: there is no
              <span class="font-mono break-all text-text">CONFIG_WRITE_TOKEN</span> on the server.
              Set it and restart to save from here; Copy and Download still work.
            </p>
          }
        </div>
        <button
          #saveButton
          class="flex h-11 shrink-0 items-center gap-2 rounded-[10px] bg-accent px-5 text-sm font-semibold text-accent-ink transition-[filter] duration-200 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:brightness-100"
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
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'sticky bottom-5 z-30 block' },
})
export class SaveBarComponent {
  readonly dirty = input.required<boolean>();
  readonly writeEnabled = input.required<boolean>();
  readonly saving = input.required<boolean>();
  readonly tokenNeeded = input.required<boolean>();
  readonly save = output<void>();
  readonly confirmToken = output<string>();
  readonly cancelToken = output<void>();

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
