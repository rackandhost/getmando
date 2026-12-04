import { render, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { signal } from '@angular/core';

import { AppCategoriesComponent } from './app-categories.component';

import { AppService } from '../../../core/services/app.service';
import { CategoryService } from '../../../core/services/category.service';
import { SearchService } from '../../../core/services/search.service';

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
  const haveSearchState = signal(false);

  const setup = async ({
    selectedCategory = 'media',
    haveSearch = false,
  }: { selectedCategory?: string; haveSearch?: boolean } = {}) => {
    appServiceMock.setSelectedCategory.mockReset();
    selectedCategoryState.set(selectedCategory);
    haveSearchState.set(haveSearch);

    return render(AppCategoriesComponent, {
      providers: [
        {
          provide: AppService,
          useValue: appServiceMock,
        },
        {
          provide: CategoryService,
          useValue: {
            categories: signal(categories),
            selectedCategory: selectedCategoryState,
          },
        },
        {
          provide: SearchService,
          useValue: {
            haveSearch: haveSearchState,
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

  it('should disable category interaction when there is an active search', async () => {
    const user = userEvent.setup();

    await setup({ haveSearch: true });

    const mediaButton = screen.getByRole('button', { name: 'Media' });

    expect(mediaButton).toBeDisabled();

    await user.click(mediaButton);

    expect(appServiceMock.setSelectedCategory).not.toHaveBeenCalled();
  });

  it('should react when search state changes after render', async () => {
    const view = await setup({ haveSearch: false });

    const mediaButton = screen.getByRole('button', { name: 'Media' });

    expect(mediaButton).toBeEnabled();
    expect(mediaButton).toHaveAttribute('aria-pressed', 'true');

    haveSearchState.set(true);
    await view.fixture.whenStable();

    expect(mediaButton).toBeDisabled();
    expect(mediaButton).toHaveAttribute('aria-pressed', 'false');

    haveSearchState.set(false);
    await view.fixture.whenStable();

    expect(mediaButton).toBeEnabled();
    expect(mediaButton).toHaveAttribute('aria-pressed', 'true');
  });

  it('should leave no tab pressed while a search is active, whatever category was selected', async () => {
    await setup({ selectedCategory: 'media', haveSearch: true });

    const tabs = screen
      .getAllByRole('button')
      .filter((button) => button.hasAttribute('aria-pressed'));

    expect(tabs).toHaveLength(categories.length);
    tabs.forEach((tab) => {
      expect(tab).toBeDisabled();
      expect(tab).toHaveAttribute('aria-pressed', 'false');
    });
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
        {
          provide: SearchService,
          useValue: {
            haveSearch: haveSearchState,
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
