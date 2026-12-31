import { computed, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import userEvent from '@testing-library/user-event';
import { render, screen, within } from '@testing-library/angular';

import {
  APP_CATEGORY,
  DEFAULT_DASHBOARD_CONFIG,
  type Category,
  type DashboardSettings,
  type SelfhostedApp,
} from '../../../core/models/dashboard.models';
import { AppService } from '../../../core/services/app.service';
import { SearchModalService } from '../../../core/search/search-modal.service';
import { CategoryService } from '../../../core/services/category.service';
import { IconService } from '../../../core/services/icon.service';
import { MetadataService } from '../../../core/services/metadata.service';
import { SearchService } from '../../../core/services/search.service';
import { SettingsService } from '../../../core/services/settings.service';
import { ThemeService } from '../../../core/services/theme.service';
import { THEME_IDS, type ThemeId } from '../../../core/themes/theme.registry';
import { expectNoAxeViolations } from '../../../../testing/a11y';
import { themeServiceStub } from '../../../../testing/theme-service.stub';

import { DashboardVerticalComponent } from './dashboard-vertical.component';

describe('DashboardVerticalComponent', () => {
  const app = (id: string, name: string): SelfhostedApp => ({
    id,
    name,
    description: `${name} description`,
    url: `https://${id}.example.com`,
    icon: { type: 'name', value: id },
    category: 'media',
    openNewTab: true,
    tags: [],
    favorite: false,
    healthCheck: false,
  });
  const plex = app('plex', 'Plex');
  const radarr = app('radarr', 'Radarr');
  const sonarr = app('sonarr', 'Sonarr');

  const categories: Category[] = [APP_CATEGORY, { id: 'media', name: 'Media' }];

  const setup = async ({
    apps = [plex, radarr, sonarr] as SelfhostedApp[] | null,
    selected = 'media',
    settings = DEFAULT_DASHBOARD_CONFIG.settings,
    theme = 'dark',
  }: {
    apps?: SelfhostedApp[] | null;
    selected?: string;
    settings?: DashboardSettings;
    theme?: ThemeId;
  } = {}) => {
    const settingsState = signal<DashboardSettings>({ ...settings, layout: 'vertical' });

    const view = await render(DashboardVerticalComponent, {
      providers: [
        provideRouter([]),
        {
          provide: AppService,
          useValue: {
            appVersion: '3.0.1',
            filteredApps: signal(apps ?? undefined),
            apps: signal<SelfhostedApp[]>(apps ?? []),
            setSelectedCategory: vi.fn(),
          },
        },
        {
          provide: SearchService,
          useValue: {
            searchEngines: signal([]),
            matchApps: (items: SelfhostedApp[]) => items,
          },
        },
        {
          provide: SettingsService,
          useValue: { settings: settingsState, layout: computed(() => settingsState().layout) },
        },
        { provide: ThemeService, useValue: themeServiceStub(theme) },
        {
          provide: MetadataService,
          useValue: { metadata: signal(DEFAULT_DASHBOARD_CONFIG.metadata) },
        },
        {
          provide: CategoryService,
          useValue: { categories: signal(categories), selectedCategory: signal(selected) },
        },
        {
          provide: IconService,
          useValue: { getIconUrl: vi.fn(() => 'https://example.com/i.png') },
        },
      ],
    });

    return { ...view, settingsState };
  };

  it('has no in-page search field and no engine selector: one Search button in the rail', async () => {
    await setup();

    const rail = screen.getByRole('complementary', { name: 'Dashboard' });

    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Select search engine/ })).not.toBeInTheDocument();
    const trigger = within(rail).getByRole('button', { name: 'Search' });
    expect(trigger).toHaveAttribute('aria-keyshortcuts', '/');
    expect(trigger.querySelector('[data-keycap]')).toHaveTextContent('/');
  });

  it('opens the search modal from the rail button', async () => {
    const view = await setup();
    const modal = TestBed.inject(SearchModalService);

    await userEvent.click(
      within(screen.getByRole('complementary', { name: 'Dashboard' })).getByRole('button', {
        name: 'Search',
      }),
    );
    view.fixture.detectChanges();

    expect(modal.isOpen()).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Search' })).toHaveAttribute('open');
  });

  it('opens the search modal on "/"', async () => {
    const view = await setup();
    const modal = TestBed.inject(SearchModalService);

    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true }),
    );
    TestBed.flushEffects();
    view.fixture.detectChanges();

    expect(modal.isOpen()).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Search' })).toHaveAttribute('open');
  });

  it('exposes an aside named Dashboard, a nav named Categories and one main', async () => {
    await setup();

    expect(screen.getByRole('complementary', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Categories' })).toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  it('has the dashboard title in the rail as the only h1 and the category name in main as h2', async () => {
    await setup();

    const rail = screen.getByRole('complementary', { name: 'Dashboard' });

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(within(rail).getByRole('heading', { level: 1 })).toHaveTextContent(
      DEFAULT_DASHBOARD_CONFIG.metadata.title,
    );
    expect(
      within(screen.getByRole('main')).getByRole('heading', { level: 2, name: 'Media' }),
    ).toBeInTheDocument();
  });

  describe('heading row', () => {
    it('reads the category and the number of items', async () => {
      await setup();

      expect(screen.getByRole('heading', { level: 2, name: 'Media' })).toBeInTheDocument();
      expect(within(screen.getByRole('main')).getByText('3 items')).toBeInTheDocument();
    });

    it('reads the category and a singular count', async () => {
      await setup({ apps: [plex] });

      expect(screen.getByRole('heading', { level: 2, name: 'Media' })).toBeInTheDocument();
      expect(within(screen.getByRole('main')).getByText('1 item')).toBeInTheDocument();
    });

    it('shows no count while the applications are loading', async () => {
      await setup({ apps: null });

      expect(within(screen.getByRole('main')).queryByText(/\d+ items?/)).not.toBeInTheDocument();
    });
  });

  describe('grid', () => {
    it('lists the applications with their cards', async () => {
      await setup();

      const list = screen.getByRole('list', { name: 'Applications' });

      expect(within(list).getAllByRole('listitem')).toHaveLength(3);
      expect(within(list).getByRole('link', { name: /Plex/ })).toHaveAttribute(
        'href',
        'https://plex.example.com',
      );
    });

    it('ignores itemsPerRow: the same markup for 1 and for 10', async () => {
      const { settingsState, fixture } = await setup();
      const list = () => screen.getByRole('list', { name: 'Applications' });

      settingsState.update((current) => ({ ...current, itemsPerRow: 1 }));
      fixture.detectChanges();
      const one = list().className;

      settingsState.update((current) => ({ ...current, itemsPerRow: 10 }));
      fixture.detectChanges();

      expect(list().className).toBe(one);
    });
  });

  it('shows the loading state while the applications are pending', async () => {
    await setup({ apps: null });

    expect(screen.getByText('Loading dashboard...')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Applications' })).not.toBeInTheDocument();
  });

  it('points a dashboard without applications to the configurator, in the main column', async () => {
    await setup({ apps: [] });

    const main = screen.getByRole('main');

    expect(
      within(main).getByRole('heading', { name: 'Your dashboard is empty' }),
    ).toBeInTheDocument();
    expect(within(main).getByRole('link', { name: 'Open the configurator' })).toHaveAttribute(
      'href',
      '/configure',
    );
    expect(within(main).queryByText(/Try adjusting your search query/)).not.toBeInTheDocument();
  });

  it('draws the controls in DOM order: brand, compact actions, search, categories, wide actions, cards', async () => {
    const { container } = await setup();

    // The theme picker's dialog is closed: its own controls are not part of the page's order.
    const controls = Array.from(container.querySelectorAll<HTMLElement>('a[href], button, input'))
      .filter((element) => !element.closest('dialog'))
      .map((element) => element.getAttribute('aria-label') ?? element.textContent?.trim());

    expect(controls).toEqual([
      // compact position of the actions, right after the brand
      'Open configurator',
      'Change theme, current: Dark',
      expect.stringContaining('Search'),
      'Apps',
      'Media',
      // wide position of the actions, after the categories
      'Open configurator settings',
      'Change theme, current: Dark',
      'Mando v3.0.1',
      'Rack&Host',
      // cards
      expect.stringContaining('Plex'),
      expect.stringContaining('Radarr'),
      expect.stringContaining('Sonarr'),
      // compact closing footer
      'Mando',
      'Rack&Host',
    ]);
  });

  it('closes the page with the footer content, which is not a landmark inside the grid', async () => {
    await setup();

    expect(screen.getByRole('contentinfo')).toHaveTextContent('Powered by Mando v3.0.1');
    expect(within(screen.getByRole('main')).queryByRole('contentinfo')).not.toBeInTheDocument();
  });

  it.each(THEME_IDS)('has no accessibility violations in the %s theme', async (theme) => {
    const { container } = await setup({ theme });

    await expectNoAxeViolations(container);
  });

  it.each(THEME_IDS)(
    'has no accessibility violations with the search modal open in the %s theme',
    async (theme) => {
      const view = await setup({ theme });
      TestBed.inject(SearchModalService).open();
      view.fixture.detectChanges();
      await userEvent.type(screen.getByRole('combobox', { name: 'Search' }), 'a');

      expect(screen.getAllByRole('option').length).toBeGreaterThan(0);
      await expectNoAxeViolations(document.body);
    },
  );

  it.each([
    ['empty', { apps: [] as SelfhostedApp[] }],
    ['loading', { apps: null }],
  ])('has no accessibility violations when %s', async (_state, options) => {
    const { container } = await setup(options);

    await expectNoAxeViolations(container);
  });
});
