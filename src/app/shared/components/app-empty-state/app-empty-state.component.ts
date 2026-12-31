import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { heroMagnifyingGlassMinus } from '@ng-icons/heroicons/outline';

import { AppService } from '../../../core/services/app.service';

/**
 * What both dashboard layouts show instead of the grid: a way into the configurator while there is
 * nothing at all to show, and a shorter note when only the selected category is empty.
 */
@Component({
  selector: 'app-empty-state',
  imports: [NgIcon, RouterLink],
  viewProviders: [provideIcons({ heroMagnifyingGlassMinus })],
  template: `
    <section
      class="flex flex-col items-start gap-2.5 rounded-[14px] border border-dashed border-line-strong bg-surface px-8 py-12"
    >
      <ng-icon
        aria-hidden="true"
        class="text-[28px] [--ng-icon__color:var(--muted)]"
        name="heroMagnifyingGlassMinus"
      />
      @if (apps().length === 0) {
        <h2 class="text-lg font-semibold text-text">Your dashboard is empty</h2>
        <p class="text-sm text-muted">Add your applications, then press Save.</p>
        <a
          class="mt-2 flex h-11 items-center rounded-[10px] bg-accent px-5 text-sm font-semibold text-accent-ink transition-[filter] duration-200 hover:brightness-110"
          routerLink="/configure"
        >
          Open the configurator
        </a>
      } @else {
        <h2 class="text-lg font-semibold text-text">No applications found</h2>
        <p class="text-sm text-muted">Add applications to it in the configurator.</p>
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class AppEmptyStateComponent {
  protected readonly apps = inject(AppService).apps;
}
