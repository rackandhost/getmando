import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { NotificationService } from '../../../core/services/notification.service';

/** Asks for the write token. It takes focus when it opens and forgets what was typed when it closes. */
@Component({
  selector: 'app-token-prompt',
  template: `
    <form class="flex flex-col gap-2.5" (submit)="submit($event)">
      <label for="field-config-write-token" class="text-[13px] font-medium text-text">
        Write token
      </label>
      <input
        #field
        id="field-config-write-token"
        type="password"
        autocomplete="off"
        aria-describedby="field-config-write-token-help"
        class="glass-field h-11 w-full rounded-[10px] px-3 font-mono text-sm font-normal text-text"
        placeholder="CONFIG_WRITE_TOKEN"
        [value]="token()"
        (input)="token.set(field.value)"
      />
      <p id="field-config-write-token-help" class="text-xs text-muted">
        Same value as <span class="font-mono text-text">CONFIG_WRITE_TOKEN</span> on the server.
        Stored only in this browser.
      </p>
      <div class="mt-1.5 flex flex-wrap gap-2.5">
        <button
          class="flex h-11 items-center rounded-[10px] bg-accent px-4 text-sm font-semibold text-accent-ink transition-[filter] duration-200 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          type="submit"
          [disabled]="busy()"
        >
          {{ confirmLabel() }}
        </button>
        <button
          class="flex h-11 items-center rounded-[10px] border border-line-strong px-3.5 text-sm font-medium text-text transition-colors duration-200 hover:bg-surface-2"
          type="button"
          (click)="cancelled.emit()"
        >
          Cancel
        </button>
      </div>
    </form>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block max-w-[520px]' },
})
export class TokenPromptComponent {
  readonly confirmLabel = input.required<string>();
  readonly busy = input(false);
  private readonly notifications = inject(NotificationService);

  /** The typed token, trimmed and never empty. */
  readonly confirmed = output<string>();
  readonly cancelled = output<void>();

  protected readonly token = signal('');
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  constructor() {
    afterNextRender(() => this.field().nativeElement.focus());
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const token = this.token().trim();
    if (!token) {
      this.notifications.error(
        'Enter the write token to save. It is the value of CONFIG_WRITE_TOKEN on the server.',
      );
      return;
    }

    this.confirmed.emit(token);
  }
}
