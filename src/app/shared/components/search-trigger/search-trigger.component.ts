import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { heroMagnifyingGlass } from '@ng-icons/heroicons/outline';

import { SearchModalService } from '../../../core/search/search-modal.service';

/**
 * The magnifier button of the horizontal layout: drawn 36 px inside a 44 × 44 px target, it opens the
 * search modal. It registers itself with `SearchModalService`, so focus comes back to it when the modal
 * was opened with `/` and nothing had focus.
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
  protected readonly modal = inject(SearchModalService);

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');

  constructor() {
    effect((onCleanup) => {
      onCleanup(this.modal.registerTrigger(this.trigger().nativeElement));
    });
  }
}
