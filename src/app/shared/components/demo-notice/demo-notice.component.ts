import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';

import { DemoService } from '../../../core/services/demo.service';

/** Tells a demo visitor where their changes live, and puts the demo back as it was. */
@Component({
  selector: 'app-demo-notice',
  template: `
    <section
      aria-label="Demo"
      class="glass-chrome flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[14px] py-2 pr-2 pl-4"
    >
      <p class="py-1 text-[13px] text-text">
        <strong class="font-semibold">Demo:</strong> your changes are saved only in this browser.
      </p>
      @if (confirming()) {
        <div aria-label="Confirm reset" class="flex flex-wrap items-center gap-2" role="group">
          <span class="text-[13px] text-muted">Your changes and backups will be deleted.</span>
          <button
            class="h-11 rounded-[10px] bg-down px-4 text-[13px] font-semibold text-accent-ink"
            data-confirm
            type="button"
            (click)="demo.reset()"
          >
            Delete and reset
          </button>
          <button
            class="h-11 rounded-[10px] border border-line-strong bg-surface-2 px-4 text-[13px] font-medium text-text"
            type="button"
            (click)="ask(false)"
          >
            Cancel
          </button>
        </div>
      } @else {
        <button
          class="h-11 rounded-[10px] border border-line-strong px-4 text-[13px] font-medium text-text transition-colors duration-200 hover:bg-surface-2"
          data-ask
          type="button"
          (click)="ask(true)"
        >
          Reset demo
        </button>
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class DemoNoticeComponent {
  protected readonly demo = inject(DemoService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly confirming = signal(false);

  /** The pressed button goes away with the switch, so focus moves to its counterpart. */
  protected ask(confirming: boolean): void {
    this.confirming.set(confirming);
    const target = confirming ? '[data-confirm]' : '[data-ask]';
    afterNextRender(() => this.host.querySelector<HTMLElement>(target)?.focus(), {
      injector: this.injector,
    });
  }
}
