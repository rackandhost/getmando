import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { DashboardConfig } from '../../../core/models/dashboard.models';
import { describeChanges } from '../config-diff';

/** What restoring one backup would change in the saved configuration. */
@Component({
  selector: 'app-backup-changes',
  template: `
    @if (!saved()) {
      <p>The saved configuration cannot be read, so there is nothing to compare with.</p>
    } @else if (backup() === undefined) {
      <p>Reading the backup…</p>
    } @else if (backup() === null) {
      <p>This backup is not a valid configuration.</p>
    } @else if (changes().length === 0) {
      <p>Restoring it would change nothing in the saved configuration.</p>
    } @else {
      <p class="font-medium text-text">If you restore this backup:</p>
      <ul aria-label="What restoring changes" class="mt-1 list-disc pl-[18px]">
        @for (line of changes(); track $index) {
          <li class="break-words">{{ line }}</li>
        }
      </ul>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-full text-[13px] text-muted' },
})
export class BackupChangesComponent {
  /** `undefined` when there is no valid saved configuration. */
  readonly saved = input.required<DashboardConfig | undefined>();
  /** `undefined` while it is being read, `null` when it is not valid. */
  readonly backup = input.required<DashboardConfig | null | undefined>();

  protected readonly changes = computed(() => {
    const saved = this.saved();
    const backup = this.backup();
    return saved && backup ? describeChanges(saved, backup) : [];
  });
}
