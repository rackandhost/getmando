import { render, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { signal } from '@angular/core';

import { AppCategoriesComponent } from './app-categories.component';

import { AppService } from '../../../core/services/app.service';
import { CategoryService } from '../../../core/services/category.service';

import { APP_CATEGORY, FAVORITES_CATEGORY, Category } from '../../../core/models/dashboard.models';
import { expectNoAxeViolations } from '../../../../testing/a11y';

describe('AppCategoriesComponent', () => {
  const categories: Category[] = [
    APP_CATEGORY,
    {
      id: 'media',
      name: 'Media',
    },
  ];

  const appServiceMock = {
    setSelectedCategory: vi.fn(),
  };

  const selectedCategoryState = signal('media');
  const categoriesState = signal(categories);

  const setup = async ({ selectedCategory = 'media' }: { selectedCategory?: string } = {}) => {
    appServiceMock.setSelectedCategory.mockReset();
    selectedCategoryState.set(selectedCategory);
    categoriesState.set(categories);

    return render(AppCategoriesComponent, {
      providers: [
        {
          provide: AppService,
          useValue: appServiceMock,
        },
        {
          provide: CategoryService,
          useValue: {
            categories: categoriesState,
            selectedCategory: selectedCategoryState,
          },
        },
      ],
    });
  };

  it('should render the available categories and expose the selected state accessibly', async () => {
    await setup();

    expect(screen.getByRole('navigation', { name: 'Categories' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apps' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Media' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('puts a decorative star on the Favorites category only', async () => {
    const view = await setup();
    categoriesState.set([FAVORITES_CATEGORY, APP_CATEGORY]);
    view.fixture.detectChanges();

    const star = (name: string) =>
      screen.getByRole('button', { name }).querySelector('ng-icon[aria-hidden="true"]');

    expect(star('Favorites')).toBeInTheDocument();
    expect(star('Apps')).not.toBeInTheDocument();
  });

  it('puts the search trigger at the left of the tabs, inside the tab bar', async () => {
    await setup();

    const nav = screen.getByRole('navigation', { name: 'Categories' });
    const [first, ...tabs] = within(nav).getAllByRole('button');

    expect(first).toHaveAccessibleName('Search');
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual(['Apps', 'Media']);
  });

  it('should have no accessibility violations', async () => {
    const view = await setup();

    await expectNoAxeViolations(view.container);
  });

  it('should change the category through AppService', async () => {
    const user = userEvent.setup();

    await setup({ selectedCategory: APP_CATEGORY.id });

    await user.click(screen.getByRole('button', { name: 'Media' }));

    expect(appServiceMock.setSelectedCategory).toHaveBeenCalledWith('media');
  });

  it('should update the selected category state after render', async () => {
    const view = await setup({ selectedCategory: 'media' });

    const appsButton = screen.getByRole('button', { name: 'Apps' });
    const mediaButton = screen.getByRole('button', { name: 'Media' });

    expect(mediaButton).toHaveAttribute('aria-pressed', 'true');
    expect(appsButton).toHaveAttribute('aria-pressed', 'false');

    selectedCategoryState.set(APP_CATEGORY.id);
    await view.fixture.whenStable();

    expect(appsButton).toHaveAttribute('aria-pressed', 'true');
    expect(mediaButton).toHaveAttribute('aria-pressed', 'false');
  });

  it('should render FAVORITES_CATEGORY when present and maintain accessibility', async () => {
    const categoriesWithFavorites: Category[] = [
      FAVORITES_CATEGORY,
      APP_CATEGORY,
      {
        id: 'media',
        name: 'Media',
      },
    ];

    selectedCategoryState.set('favorites');

    await render(AppCategoriesComponent, {
      providers: [
        {
          provide: AppService,
          useValue: appServiceMock,
        },
        {
          provide: CategoryService,
          useValue: {
            categories: signal(categoriesWithFavorites),
            selectedCategory: selectedCategoryState,
          },
        },
      ],
    });

    const favoritesButton = screen.getByRole('button', { name: 'Favorites' });

    expect(favoritesButton).toBeInTheDocument();
    expect(favoritesButton).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Apps' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Media' })).toBeInTheDocument();
  });
});
