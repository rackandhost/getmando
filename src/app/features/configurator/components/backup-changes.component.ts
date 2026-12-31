import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { ConfigChange } from '../config-diff';

const MARKS: Record<ConfigChange['kind'], { mark: string; label: string; class: string }> = {
  add: { mark: '+', label: 'Adds', class: 'bg-up-bg text-up' },
  remove: { mark: '−', label: 'Removes', class: 'bg-down-bg text-down' },
  change: { mark: '~', label: 'Changes', class: 'bg-accent/14 text-accent' },
  // Its head already reads "Reorders …".
  order: { mark: '↕', label: '', class: 'bg-surface-2 text-muted' },
};

/** What restoring one backup would change in the saved configuration. */
@Component({
  selector: 'app-backup-changes',
  template: `
    @if (note(); as text) {
      <p class="text-[13px] text-muted">{{ text }}</p>
    } @else {
      <p class="mb-2 text-[13px] font-semibold text-text">If you restore this backup</p>
      <ul aria-label="What restoring changes" class="flex flex-col gap-1.5">
        @for (change of changes(); track $index) {
          <li class="flex items-baseline gap-2.5 text-[13px] leading-normal">
            <span
              aria-hidden="true"
              class="grid size-[18px] shrink-0 translate-y-[3px] place-items-center rounded-[5px] font-mono text-xs font-semibold"
              [class]="marks[change.kind].class"
              >{{ marks[change.kind].mark }}</span
            >
            <span class="min-w-0 wrap-anywhere">
              <span class="sr-only">{{ marks[change.kind].label }} </span>
              <span class="font-semibold text-text">{{ change.head }}</span>
              <span class="text-muted"> {{ change.detail }}</span>
            </span>
          </li>
        }
      </ul>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'mx-3.5 mb-3.5 ml-[38px] block rounded-xl border border-line bg-field px-3.5 py-3 max-[601px]:ml-3',
  },
})
export class BackupChangesComponent {
  readonly changes = input.required<readonly ConfigChange[]>();
  /** Shown instead of the list when there is nothing to list. */
  readonly note = input.required<string | null>();

  protected readonly marks = MARKS;
}
