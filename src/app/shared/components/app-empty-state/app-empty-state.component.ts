import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  heroArrowRight,
  heroArrowUpTray,
  heroPlus,
  heroSquaresPlus,
} from '@ng-icons/heroicons/outline';

import { BOOKMARKS_CATEGORY } from '../../../core/models/dashboard.models';
import { AppService } from '../../../core/services/app.service';
import { BookmarkService } from '../../../core/services/bookmark.service';
import { CategoryService } from '../../../core/services/category.service';

/** The configurator's Data section, where a YAML file is imported and backups are restored. */
const DATA_SECTION = 'section-data';

/**
 * What both dashboard layouts show instead of the grid: a welcome with the ways into the configurator
 * while there is nothing at all to show, and a shorter note when only the selected category is empty.
 */
@Component({
  selector: 'app-empty-state',
  imports: [NgIcon, RouterLink],
  viewProviders: [provideIcons({ heroArrowRight, heroArrowUpTray, heroPlus, heroSquaresPlus })],
  templateUrl: 'app-empty-state.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class AppEmptyStateComponent {
  private readonly apps = inject(AppService).apps;
  private readonly bookmarks = inject(BookmarkService).bookmarks;
  private readonly categories = inject(CategoryService);

  protected readonly dataSection = DATA_SECTION;
  protected readonly blank = computed(
    () => this.apps().length === 0 && this.bookmarks().length === 0,
  );
  protected readonly onBookmarks = computed(
    () => this.categories.selectedCategory() === BOOKMARKS_CATEGORY.id,
  );
  protected readonly categoryName = computed(
    () =>
      this.categories
        .categories()
        .find((category) => category.id === this.categories.selectedCategory())?.name,
  );
}
