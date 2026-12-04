import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { render, screen, within, type RenderResult } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';

import {
  BOOKMARKS_CATEGORY,
  DEFAULT_DASHBOARD_CONFIG,
  type DashboardConfig,
  type DashboardSettings,
  type SelfhostedApp,
} from '../../../core/models/dashboard.models';
import { SearchModalService } from '../../../core/search/search-modal.service';
import { AppService } from '../../../core/services/app.service';
import { AppStatusService, type AppStatus } from '../../../core/services/app-status.service';
import { ConfigService } from '../../../core/services/config.service';
import { IconService } from '../../../core/services/icon.service';
import { SearchService } from '../../../core/services/search.service';
import { SettingsService } from '../../../core/services/settings.service';
import { expectNoAxeViolations } from '../../../../testing/a11y';

import { SearchModalComponent } from './search-modal.component';

const app = (overrides: Partial<SelfhostedApp>): SelfhostedApp => ({
  id: 'app',
  name: 'App',
  description: '',
  url: 'https://app.example',
  icon: { type: 'name', value: 'app' },
  category: 'media',
  openNewTab: true,
  tags: [],
  favorite: false,
  healthCheck: false,
  ...overrides,
});

const plex = app({
  id: 'plex',
  name: 'Plex',
  description: 'Media server',
  url: 'https://plex.example',
  tags: ['streaming'],
  healthCheck: true,
  favorite: true,
});
const sonarr = app({
  id: 'sonarr',
  name: 'Sonarr',
  description: 'TV manager',
  url: 'https://sonarr.example',
  tags: ['media'],
});
const github = app({
  id: 'github',
  name: 'GitHub',
  description: 'Code hosting',
  url: 'https://github.com/rackandhost',
  category: BOOKMARKS_CATEGORY.id,
});

interface OpenedLink {
  href: string | null;
  target: string | null;
  rel: string | null;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

describe('SearchModalComponent', () => {
  let modal: SearchModalService;
  let view: RenderResult<SearchModalComponent>;
  let apps: WritableSignal<SelfhostedApp[]>;
  let config: WritableSignal<DashboardConfig>;
  let statuses: WritableSignal<Record<string, AppStatus>>;
  let settings: WritableSignal<Pick<DashboardSettings, 'showDescriptions'>>;
  const scrollIntoView = vi.fn();
  const outside: HTMLElement[] = [];
  let opened: OpenedLink[];

  /** The links the modal clicked. jsdom cannot navigate: cancel the click and keep what the browser would see. */
  const recordOpenedLink = (event: Event) => {
    if (!(event.target instanceof HTMLAnchorElement)) return;
    event.preventDefault();
    const { target } = event;
    const { ctrlKey, metaKey, shiftKey } = event as MouseEvent;
    opened.push({
      href: target.getAttribute('href'),
      target: target.getAttribute('target'),
      rel: target.getAttribute('rel'),
      ctrlKey,
      metaKey,
      shiftKey,
    });
  };

  const enableEngines = (...ids: DashboardSettings['searchEngines']) =>
    config.set({
      ...DEFAULT_DASHBOARD_CONFIG,
      settings: { ...DEFAULT_DASHBOARD_CONFIG.settings, searchEngines: ids },
    });

  const setup = async () => {
    apps = signal([plex, sonarr, github]);
    statuses = signal({});
    settings = signal({ showDescriptions: true });
    config = signal(DEFAULT_DASHBOARD_CONFIG);
    enableEngines('startpage', 'youtube');

    view = await render(SearchModalComponent, {
      providers: [
        { provide: AppService, useValue: { apps: apps.asReadonly() } },
        { provide: AppStatusService, useValue: { statuses: statuses.asReadonly() } },
        { provide: ConfigService, useValue: { config: config.asReadonly() } },
        { provide: IconService, useValue: { getIconUrl: () => 'https://icons.example/icon.png' } },
        { provide: SettingsService, useValue: { settings: settings.asReadonly() } },
      ],
    });
    modal = TestBed.inject(SearchModalService);
  };

  const sync = () => {
    TestBed.flushEffects();
    view.fixture.detectChanges();
  };

  const open = () => {
    modal.open();
    sync();
  };

  const dialog = () => document.querySelector('dialog') as HTMLDialogElement;
  const field = () => screen.getByRole('combobox', { name: 'Search', hidden: true });
  const closeButton = () => screen.getByRole('button', { name: 'Close', hidden: true });
  const options = () => screen.getAllByRole('option');
  const optionTitles = () => options().map((option) => option.textContent?.trim());
  const selected = () =>
    options()
      .filter((option) => option.getAttribute('aria-selected') === 'true')
      .map((option) => option.getAttribute('id'));
  const type = async (text: string) => {
    await userEvent.type(field(), text);
  };

  const button = (): HTMLButtonElement => {
    const element = document.createElement('button');
    document.body.appendChild(element);
    outside.push(element);
    return element;
  };

  beforeEach(() => {
    opened = [];
    document.addEventListener('click', recordOpenedLink);
    scrollIntoView.mockClear();
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: scrollIntoView,
    });
  });

  afterEach(() => {
    document.removeEventListener('click', recordOpenedLink);
    outside.splice(0).forEach((element) => element.remove());
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  it('is closed until the service opens it', async () => {
    await setup();

    expect(dialog()).not.toHaveAttribute('open');
  });

  describe('when it opens', () => {
    it('shows a native modal dialog named Search with the query field focused and empty', async () => {
      await setup();

      open();

      expect(dialog()).toHaveAttribute('open');
      expect(screen.getByRole('dialog', { name: 'Search' })).toBe(dialog());
      expect(field()).toHaveFocus();
      expect(field()).toHaveValue('');
    });

    it('names the field Search and keeps the placeholder free of any engine', async () => {
      await setup();

      open();

      expect(field()).toHaveAttribute('placeholder', 'Search applications, bookmarks and the web…');
    });

    it('shows the ESC button named Close and the platform-neutral hints', async () => {
      await setup();

      open();

      expect(closeButton()).toHaveTextContent('ESC');
      const hints = dialog().querySelector('[data-testid="search-hints"]');
      expect(hints).toHaveTextContent('↑ ↓ navigate');
      expect(hints).toHaveTextContent('↵ open');
      expect(hints).toHaveTextContent('esc close');
    });

    it('does not show the dialog twice when asked to open again', async () => {
      await setup();
      open();
      const showModal = vi.spyOn(dialog(), 'showModal');

      open();

      expect(showModal).not.toHaveBeenCalled();
    });
  });

  describe('every way out closes the modal, clears the query and tells the service', () => {
    const typeQuery = async (text: string) => {
      await type(text);
      expect(field()).toHaveValue(text);
    };

    it('the ESC button', async () => {
      await setup();
      open();
      await typeQuery('media');

      await userEvent.click(closeButton());

      expect(dialog()).not.toHaveAttribute('open');
      expect(modal.isOpen()).toBe(false);
      open();
      expect(field()).toHaveValue('');
    });

    it('the ESC button from the keyboard', async () => {
      await setup();
      open();
      await typeQuery('media');
      closeButton().focus();

      await userEvent.keyboard('{Enter}');

      expect(dialog()).not.toHaveAttribute('open');
      expect(modal.isOpen()).toBe(false);
    });

    it('the native close of the dialog, as Escape does', async () => {
      await setup();
      open();
      await typeQuery('media');

      dialog().close();
      sync();

      expect(modal.isOpen()).toBe(false);
      open();
      expect(field()).toHaveValue('');
    });

    it('the service closing it', async () => {
      await setup();
      open();
      await typeQuery('media');

      modal.close();
      sync();

      expect(dialog()).not.toHaveAttribute('open');
      open();
      expect(field()).toHaveValue('');
    });

    it('a press and release on the backdrop', async () => {
      await setup();
      open();
      await typeQuery('media');

      await userEvent.pointer([
        { keys: '[MouseLeft>]', target: dialog() },
        { keys: '[/MouseLeft]', target: dialog() },
      ]);

      expect(dialog()).not.toHaveAttribute('open');
      expect(modal.isOpen()).toBe(false);
    });

    it('but not a press inside the dialog released on the backdrop, as a text selection does', async () => {
      await setup();
      open();

      await userEvent.pointer([
        { keys: '[MouseLeft>]', target: field() },
        { keys: '[/MouseLeft]', target: dialog() },
      ]);

      expect(dialog()).toHaveAttribute('open');
      expect(modal.isOpen()).toBe(true);
    });

    it('and not a click on the dialog content', async () => {
      await setup();
      open();

      await userEvent.click(field());

      expect(dialog()).toHaveAttribute('open');
    });
  });

  describe('focus on close', () => {
    it('returns to the element that had focus before opening', async () => {
      await setup();
      const origin = button();
      origin.focus();
      open();

      await userEvent.click(closeButton());

      expect(origin).toHaveFocus();
    });

    it('returns to the search trigger when that element was body, as after "/"', async () => {
      await setup();
      const trigger = button();
      modal.registerTrigger(trigger);
      expect(document.activeElement).toBe(document.body);
      open();

      await userEvent.click(closeButton());

      expect(trigger).toHaveFocus();
    });

    it('prefers the trigger that can take focus when the rail renders two', async () => {
      await setup();
      const hidden = document.createElement('button');
      const shown = button();
      modal.registerTrigger(hidden);
      modal.registerTrigger(shown);
      open();

      await userEvent.click(closeButton());

      expect(shown).toHaveFocus();
    });

    it('goes to the trigger when the element that had focus left the page', async () => {
      await setup();
      const trigger = button();
      modal.registerTrigger(trigger);
      const origin = button();
      origin.focus();
      open();
      origin.remove();

      await userEvent.click(closeButton());

      expect(trigger).toHaveFocus();
    });
  });

  describe('Tab', () => {
    it('wraps from the ESC button to the query field', async () => {
      await setup();
      open();
      closeButton().focus();

      await userEvent.tab();

      expect(field()).toHaveFocus();
    });

    it('wraps from the query field back to the ESC button with Shift', async () => {
      await setup();
      open();

      await userEvent.tab({ shift: true });

      expect(closeButton()).toHaveFocus();
    });
  });

  describe('results', () => {
    it('groups every application and bookmark for an empty query, with no web search', async () => {
      await setup();

      open();

      expect(screen.getByRole('group', { name: 'Applications' })).toBeInTheDocument();
      expect(screen.getByRole('group', { name: 'Bookmarks' })).toBeInTheDocument();
      expect(screen.queryByRole('group', { name: 'Search the web' })).not.toBeInTheDocument();
      expect(
        within(screen.getByRole('group', { name: 'Applications' }))
          .getAllByRole('option')
          .map((option) => option.textContent),
      ).toEqual([expect.stringContaining('Plex'), expect.stringContaining('Sonarr')]);
      expect(
        within(screen.getByRole('group', { name: 'Bookmarks' })).getAllByRole('option'),
      ).toHaveLength(1);
    });

    it('shows a favourite under Applications and has no Favourites group', async () => {
      await setup();

      open();

      expect(screen.getAllByRole('group')).toHaveLength(2);
      expect(screen.queryByRole('group', { name: /favou?rites/i })).not.toBeInTheDocument();
      expect(
        within(screen.getByRole('group', { name: 'Applications' })).getByRole('option', {
          name: 'Plex',
        }),
      ).toBeInTheDocument();
    });

    it('filters by the query and adds one web row per enabled engine, in order', async () => {
      await setup();
      open();

      await type('media');

      const applications = within(screen.getByRole('group', { name: 'Applications' }));
      expect(applications.getAllByRole('option')).toHaveLength(2);
      expect(screen.queryByRole('group', { name: 'Bookmarks' })).not.toBeInTheDocument();
      const web = within(screen.getByRole('group', { name: 'Search the web' }));
      expect(web.getAllByRole('option').map((option) => option.textContent)).toEqual([
        expect.stringContaining('Search “media” on Startpage'),
        expect.stringContaining('Search “media” on YouTube'),
      ]);
    });

    it('still matches with a trailing space', async () => {
      await setup();
      open();

      await type('plex ');

      expect(
        within(screen.getByRole('group', { name: 'Applications' })).getByRole('option', {
          name: 'Plex',
        }),
      ).toBeInTheDocument();
    });

    it('omits the headings of empty groups: only the web group remains without a local match', async () => {
      await setup();
      open();

      await type('zzzz');

      expect(screen.getAllByRole('group')).toHaveLength(1);
      expect(screen.getByRole('group', { name: 'Search the web' })).toBeInTheDocument();
      expect(screen.queryByText('Applications')).not.toBeInTheDocument();
      expect(screen.queryByText('Bookmarks')).not.toBeInTheDocument();
    });

    it('offers no web row for a blank query', async () => {
      await setup();
      open();

      await type('   ');

      expect(screen.queryByRole('group', { name: 'Search the web' })).not.toBeInTheDocument();
    });

    it('offers no web row when no engine is enabled', async () => {
      await setup();
      enableEngines();
      open();

      await type('media');

      expect(screen.queryByRole('group', { name: 'Search the web' })).not.toBeInTheDocument();
    });

    it('titles a web row with the trimmed query and gives it a globe tile and the engine as subtitle', async () => {
      await setup();
      enableEngines('startpage');
      open();

      await type('  home assistant ');

      const row = screen.getByRole('option', { name: 'Search “home assistant” on Startpage' });
      expect(row).toHaveAccessibleDescription('Startpage');
      expect(row.querySelector('ng-icon[name="heroGlobeAlt"]')).not.toBeNull();
      expect(row.querySelector('img')).toBeNull();
    });

    it('gives application and bookmark rows their icon', async () => {
      await setup();
      open();

      const row = screen.getByRole('option', { name: 'GitHub' });

      expect(row.querySelector('img')).toHaveAttribute('src', 'https://icons.example/icon.png');
    });

    it('uses the description as the subtitle when showDescriptions is on', async () => {
      await setup();
      open();

      expect(screen.getByRole('option', { name: 'Sonarr' })).toHaveAccessibleDescription(
        'TV manager',
      );
      expect(screen.getByRole('option', { name: 'GitHub' })).toHaveAccessibleDescription(
        'Code hosting',
      );
    });

    it('uses the hostname as the subtitle when showDescriptions is off', async () => {
      await setup();
      settings.set({ showDescriptions: false });
      open();

      expect(screen.getByRole('option', { name: 'Sonarr' })).toHaveAccessibleDescription(
        'sonarr.example',
      );
      expect(screen.getByRole('option', { name: 'GitHub' })).toHaveAccessibleDescription(
        'github.com',
      );
    });

    it('lists what the grid hides: the modal matches every category', async () => {
      await setup();
      apps.set([plex, app({ id: 'grafana', name: 'Grafana', category: 'tools' })]);
      open();

      await type('graf');

      expect(
        within(screen.getByRole('group', { name: 'Applications' })).getByRole('option', {
          name: 'Grafana',
        }),
      ).toBeInTheDocument();
    });

    it('does not drive the dashboard search state', async () => {
      await setup();
      const setSearchQuery = vi.spyOn(TestBed.inject(SearchService), 'setSearchQuery');
      open();

      await type('media');

      expect(setSearchQuery).not.toHaveBeenCalled();
    });
  });

  describe('status pill', () => {
    it('shows UP on a health-checked application and names the option online', async () => {
      await setup();
      statuses.set({ plex: { status: 'up', checkedAt: '2026-12-04T10:00:00Z' } });
      open();

      const row = screen.getByRole('option', { name: 'Plex, online' });
      const pill = row.querySelector('[data-status]');

      expect(pill).toHaveAttribute('data-status', 'up');
      expect(pill).toHaveTextContent('UP');
      expect(pill).toHaveAttribute('aria-hidden', 'true');
    });

    it('shows DOWN and names the option offline', async () => {
      await setup();
      statuses.set({ plex: { status: 'down', checkedAt: '2026-12-04T10:00:00Z' } });
      open();

      const row = screen.getByRole('option', { name: 'Plex, offline' });

      expect(row.querySelector('[data-status]')).toHaveTextContent('DOWN');
    });

    it('shows no pill before a check has run', async () => {
      await setup();
      open();

      const row = screen.getByRole('option', { name: 'Plex' });

      expect(row.querySelector('[data-status]')).toBeNull();
    });

    it('shows no pill on applications without healthCheck, bookmarks and web rows', async () => {
      await setup();
      statuses.set({
        plex: { status: 'up', checkedAt: '2026-12-04T10:00:00Z' },
        sonarr: { status: 'up', checkedAt: '2026-12-04T10:00:00Z' },
        github: { status: 'up', checkedAt: '2026-12-04T10:00:00Z' },
      });
      open();
      await type('e');

      const withPill = options().filter((option) => option.querySelector('[data-status]'));

      expect(withPill).toHaveLength(1);
      expect(withPill[0]).toHaveAccessibleName('Plex, online');
    });
  });

  describe('highlight', () => {
    it('starts on the first row and shows the ↵ keycap on that row only', async () => {
      await setup();

      open();

      const rows = options();
      expect(rows[0]).toHaveAttribute('aria-selected', 'true');
      rows.slice(1).forEach((row) => expect(row).toHaveAttribute('aria-selected', 'false'));
      const keycaps = rows.flatMap((row) => Array.from(row.querySelectorAll('[data-keycap]')));
      expect(keycaps).toHaveLength(1);
      expect(rows[0].contains(keycaps[0])).toBe(true);
      expect(keycaps[0]).toHaveTextContent('↵');
      expect(keycaps[0]).toHaveAttribute('aria-hidden', 'true');
    });

    it('moves to the row under the pointer, and the keycap with it', async () => {
      await setup();
      open();
      const rows = options();

      await userEvent.hover(rows[2]);

      expect(rows[2]).toHaveAttribute('aria-selected', 'true');
      expect(rows[0]).toHaveAttribute('aria-selected', 'false');
      expect(rows[2].querySelector('[data-keycap]')).not.toBeNull();
      expect(rows[0].querySelector('[data-keycap]')).toBeNull();
    });

    it('goes back to the first row when the query changes', async () => {
      await setup();
      open();
      await userEvent.hover(options()[2]);

      await type('e');

      expect(selected()).toEqual([options()[0].getAttribute('id')]);
    });

    it('goes back to the first row when the modal is reopened', async () => {
      await setup();
      open();
      await userEvent.hover(options()[2]);
      modal.close();
      sync();

      open();

      expect(selected()).toEqual([options()[0].getAttribute('id')]);
    });
  });

  describe('combobox pattern', () => {
    it('points the field at the list and at the highlighted option', async () => {
      await setup();
      open();

      const list = screen.getByRole('listbox');

      expect(field()).toHaveAttribute('aria-controls', list.getAttribute('id'));
      expect(field()).toHaveAttribute('aria-expanded', 'true');
      expect(field()).toHaveAttribute('aria-activedescendant', options()[0].getAttribute('id'));
    });

    it('follows the highlight', async () => {
      await setup();
      open();

      await userEvent.hover(options()[1]);

      expect(field()).toHaveAttribute('aria-activedescendant', options()[1].getAttribute('id'));
    });

    it('is collapsed and points at nothing when there is no row', async () => {
      await setup();
      apps.set([]);
      enableEngines();
      open();

      expect(field()).toHaveAttribute('aria-expanded', 'false');
      expect(field()).not.toHaveAttribute('aria-activedescendant');
    });

    it('has no accessibility violations with results, a status pill and web rows', async () => {
      await setup();
      statuses.set({ plex: { status: 'up', checkedAt: '2026-12-04T10:00:00Z' } });
      open();
      await type('e');

      await expectNoAxeViolations(dialog());
    });
  });

  describe('arrow keys', () => {
    it('move the highlight down and up, and the field follows', async () => {
      await setup();
      open();

      await userEvent.keyboard('{ArrowDown}');
      expect(selected()).toEqual([options()[1].getAttribute('id')]);
      expect(field()).toHaveAttribute('aria-activedescendant', options()[1].getAttribute('id'));

      await userEvent.keyboard('{ArrowUp}');
      expect(selected()).toEqual([options()[0].getAttribute('id')]);
    });

    it('wrap at both ends', async () => {
      await setup();
      open();
      await type('e');
      const rows = options();
      const last = rows[rows.length - 1];

      await userEvent.keyboard('{ArrowUp}');
      expect(selected()).toEqual([last.getAttribute('id')]);

      await userEvent.keyboard('{ArrowDown}');
      expect(selected()).toEqual([rows[0].getAttribute('id')]);
    });

    it('scroll the highlighted row into view with block nearest', async () => {
      await setup();
      open();

      await userEvent.keyboard('{ArrowDown}');

      expect(scrollIntoView).toHaveBeenCalledOnce();
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
      expect(scrollIntoView.mock.contexts[0]).toBe(options()[1]);
    });

    it('are not what scrolls the list when the pointer or the query moves the highlight', async () => {
      await setup();
      open();

      await userEvent.hover(options()[2]);
      await type('e');

      expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it('do nothing without rows', async () => {
      await setup();
      apps.set([]);
      enableEngines();
      open();

      await userEvent.keyboard('{ArrowDown}{ArrowUp}');

      expect(scrollIntoView).not.toHaveBeenCalled();
      expect(field()).not.toHaveAttribute('aria-activedescendant');
    });

    it('are kept from moving the text cursor', async () => {
      await setup();
      open();

      const event = new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        bubbles: true,
        cancelable: true,
      });
      field().dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    });
  });

  describe('Escape', () => {
    const pressEscape = (target: HTMLElement) => {
      const event = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(event);
      sync();
      return event;
    };

    it('closes the modal and clears the query from the query field', async () => {
      await setup();
      open();
      await type('media');

      pressEscape(field());

      expect(dialog()).not.toHaveAttribute('open');
      expect(modal.isOpen()).toBe(false);
      open();
      expect(field()).toHaveValue('');
    });

    it('closes the modal from the ESC button too', async () => {
      await setup();
      open();

      pressEscape(closeButton());

      expect(dialog()).not.toHaveAttribute('open');
      expect(modal.isOpen()).toBe(false);
    });

    it('hands focus back like every other way out', async () => {
      await setup();
      const origin = button();
      origin.focus();
      open();

      pressEscape(field());

      expect(origin).toHaveFocus();
    });
  });

  describe('Home and End', () => {
    it.each(['Home', 'End'])('are not bound, so %s keeps moving the text cursor', async (key) => {
      await setup();
      open();
      await userEvent.hover(options()[2]);
      const highlighted = selected();

      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      field().dispatchEvent(event);
      sync();

      expect(event.defaultPrevented).toBe(false);
      expect(selected()).toEqual(highlighted);
      expect(scrollIntoView).not.toHaveBeenCalled();
    });
  });

  describe('activation', () => {
    const optionNamed = (name: string) => screen.getByRole('option', { name });

    it('opens the highlighted application on Enter in a new tab, and closes, clears and returns focus', async () => {
      await setup();
      const origin = button();
      origin.focus();
      open();
      await type('pl');

      await userEvent.keyboard('{Enter}');

      expect(opened).toEqual([
        {
          href: 'https://plex.example',
          target: '_blank',
          rel: 'noopener noreferrer',
          ctrlKey: false,
          metaKey: false,
          shiftKey: false,
        },
      ]);
      expect(dialog()).not.toHaveAttribute('open');
      expect(modal.isOpen()).toBe(false);
      expect(origin).toHaveFocus();
      open();
      expect(field()).toHaveValue('');
    });

    it('opens the row moved to with the arrow keys', async () => {
      await setup();
      open();

      await userEvent.keyboard('{ArrowDown}{Enter}');

      expect(opened.map(({ href }) => href)).toEqual(['https://sonarr.example']);
    });

    it('opens a clicked row, not the highlighted one', async () => {
      await setup();
      open();

      await userEvent.click(optionNamed('Sonarr'));

      expect(opened.map(({ href }) => href)).toEqual(['https://sonarr.example']);
      expect(dialog()).not.toHaveAttribute('open');
    });

    it('keeps the current tab for a bookmark whose openNewTab is false', async () => {
      await setup();
      apps.set([plex, { ...github, openNewTab: false }]);
      open();

      await userEvent.click(optionNamed('GitHub'));

      expect(opened).toEqual([
        {
          href: 'https://github.com/rackandhost',
          target: null,
          rel: null,
          ctrlKey: false,
          metaKey: false,
          shiftKey: false,
        },
      ]);
      expect(dialog()).not.toHaveAttribute('open');
    });

    it('forwards Ctrl, Meta and Shift from Enter', async () => {
      await setup();
      open();

      await userEvent.keyboard('{Control>}{Enter}{/Control}');
      open();
      await userEvent.keyboard('{Meta>}{Enter}{/Meta}');
      open();
      await userEvent.keyboard('{Shift>}{Enter}{/Shift}');

      expect(opened.map(({ ctrlKey, metaKey, shiftKey }) => [ctrlKey, metaKey, shiftKey])).toEqual([
        [true, false, false],
        [false, true, false],
        [false, false, true],
      ]);
    });

    it('forwards the modifiers of a click', async () => {
      await setup();
      open();

      const user = userEvent.setup();
      await user.keyboard('{Control>}');
      await user.click(optionNamed('Sonarr'));
      await user.keyboard('{/Control}');

      expect(opened[0]).toMatchObject({ href: 'https://sonarr.example', ctrlKey: true });
    });

    it('opens a web search with the encoded, trimmed query, always in a new tab', async () => {
      await setup();
      enableEngines('startpage', 'youtube');
      open();
      await type('  zzzz ');

      await userEvent.keyboard('{Enter}');

      expect(opened).toEqual([
        {
          href: 'https://www.startpage.com/sp/search?q=zzzz',
          target: '_blank',
          rel: 'noopener noreferrer',
          ctrlKey: false,
          metaKey: false,
          shiftKey: false,
        },
      ]);
    });

    it('encodes spaces and reserved characters in the query', async () => {
      await setup();
      enableEngines('google');
      open();
      await type('home assistant');

      await userEvent.keyboard('{Enter}');
      open();
      await type('a&b#c%d');
      await userEvent.keyboard('{Enter}');

      expect(opened.map(({ href }) => href)).toEqual([
        'https://www.google.com/search?q=home%20assistant',
        'https://www.google.com/search?q=a%26b%23c%25d',
      ]);
    });

    it('opens the clicked engine rather than the first', async () => {
      await setup();
      enableEngines('startpage', 'youtube');
      open();
      await type('lofi beats');

      await userEvent.click(optionNamed('Search “lofi beats” on YouTube'));

      expect(opened.map(({ href }) => href)).toEqual([
        'https://www.youtube.com/results?search_query=lofi%20beats',
      ]);
    });

    it('ignores Enter while an IME composition is in progress', async () => {
      await setup();
      open();

      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        isComposing: true,
        bubbles: true,
        cancelable: true,
      });
      field().dispatchEvent(event);
      sync();

      expect(opened).toEqual([]);
      expect(event.defaultPrevented).toBe(false);
      expect(dialog()).toHaveAttribute('open');
    });

    it('ignores Enter when there is no row to open', async () => {
      await setup();
      enableEngines();
      open();
      await type('zzzz');

      await userEvent.keyboard('{Enter}');

      expect(opened).toEqual([]);
      expect(dialog()).toHaveAttribute('open');
    });
  });

  describe('empty states', () => {
    const noResults = 'No results. Turn on a search engine in Settings to search the web.';

    it('shows only the web rows when nothing local matches and an engine is on', async () => {
      await setup();
      enableEngines('startpage');
      open();
      await type('zzzz');

      expect(screen.getAllByRole('option')).toHaveLength(1);
      expect(screen.getByRole('option', { name: 'Search “zzzz” on Startpage' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect(screen.queryByText(noResults)).not.toBeInTheDocument();
    });

    it('shows the copy and no rows when nothing matches and no engine is on', async () => {
      await setup();
      enableEngines();
      open();
      await type('zzzz');

      expect(screen.getByRole('status')).toHaveTextContent(noResults);
      expect(screen.queryAllByRole('option')).toHaveLength(0);
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    it('does not show the copy and the web rows together', async () => {
      await setup();
      enableEngines('startpage');
      open();
      await type('zzzz');

      expect(screen.getByRole('status', { hidden: true })).toBeEmptyDOMElement();
    });

    it('does not show the copy while the query is empty', async () => {
      await setup();
      apps.set([]);
      enableEngines();
      open();

      expect(screen.getByRole('status', { hidden: true })).toBeEmptyDOMElement();
    });

    it('does not show the copy when something matches, even with no engine on', async () => {
      await setup();
      enableEngines();
      open();
      await type('plex');

      expect(screen.getByRole('status', { hidden: true })).toBeEmptyDOMElement();
      expect(screen.getAllByRole('option')).toHaveLength(1);
    });
  });
});
