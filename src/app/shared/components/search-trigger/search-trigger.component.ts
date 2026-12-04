import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { heroMagnifyingGlass } from '@ng-icons/heroicons/outline';

import { SearchModalService } from '../../../core/search/search-modal.service';

export type SearchTriggerVariant = 'icon' | 'rail';

/*
 * Tailwind reads class names as whole literals from the source text, so none is assembled at runtime.
 */
const ICON_CLASS = 'group grid size-11 shrink-0 place-items-center rounded-xl text-text';
const RAIL_CLASS =
  'glass-field flex h-11 w-full items-center gap-2.5 rounded-[14px] pr-2 pl-3.5 text-left text-sm text-muted';

/**
 * The button that opens the search modal. `icon` is the horizontal layout's magnifier, drawn 36 px
 * inside a 44 × 44 px target. `rail` is the vertical rail's full-width 44 px button: the word Search
 * and a `/` keycap, never a magnifier alone. It registers itself with `SearchModalService`, so focus
 * comes back to it when the modal was opened with `/` and nothing had focus.
 */
@Component({
  selector: 'app-search-trigger',
  imports: [NgIcon],
  templateUrl: 'search-trigger.component.html',
  viewProviders: [provideIcons({ heroMagnifyingGlass })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class SearchTriggerComponent {
  readonly variant = input<SearchTriggerVariant>('icon');

  protected readonly modal = inject(SearchModalService);
  protected readonly buttonClass = computed(() =>
    this.variant() === 'icon' ? ICON_CLASS : RAIL_CLASS,
  );

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');

  constructor() {
    effect((onCleanup) => {
      onCleanup(this.modal.registerTrigger(this.trigger().nativeElement));
    });
  }
}
