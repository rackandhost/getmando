import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { heroStarSolid } from '@ng-icons/heroicons/solid';

import { FAVORITES_CATEGORY } from '../../../core/models/dashboard.models';
import { AppService } from '../../../core/services/app.service';
import { CategoryService } from '../../../core/services/category.service';
import { HorizontalNavDirective } from '../../directives/horizontal-nav.directive';
import { SearchTriggerComponent } from '../search-trigger/search-trigger.component';

@Component({
  selector: 'app-categories',
  standalone: true,
  imports: [CommonModule, HorizontalNavDirective, NgIcon, SearchTriggerComponent],
  viewProviders: [provideIcons({ heroStarSolid })],
  templateUrl: 'app-categories.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppCategoriesComponent {
  private readonly appService = inject(AppService);
  private readonly categoryService = inject(CategoryService);

  protected readonly favoritesId = FAVORITES_CATEGORY.id;
  readonly categories = this.categoryService.categories;
  readonly selectedCategory = this.categoryService.selectedCategory;

  /**
   * Handle category change
   */
  onCategoryChange(categoryId: string): void {
    this.appService.setSelectedCategory(categoryId);
  }
}
