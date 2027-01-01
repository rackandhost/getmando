import { TestBed } from '@angular/core/testing';
import { computed, type Provider, signal, type WritableSignal } from '@angular/core';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/angular';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { NEVER, Observable, of, Subject } from 'rxjs';

import {
  DashboardConfig,
  DashboardLayout,
  DashboardSettings,
  DEFAULT_DASHBOARD_CONFIG,
} from '../../core/models/dashboard.models';
import { AppService } from '../../core/services/app.service';
import { ConfigExportService } from '../../core/services/config-export.service';
import {
  ConfigWriteService,
  type ConfigWriteResult,
} from '../../core/services/config-write.service';
import { DemoService } from '../../core/services/demo.service';
import { LoggerService } from '../../core/services/logger.service';
import { NotificationService } from '../../core/services/notification.service';
import { SettingsService } from '../../core/services/settings.service';
import { YamlCodecService } from '../../core/services/yaml-codec.service';
import { MetadataService } from '../../core/services/metadata.service';
import { ThemeService } from '../../core/services/theme.service';
import { THEME_IDS, type ThemeSetting } from '../../core/themes/theme.registry';
import { MountedConfigResult, YamlLoaderService } from '../../core/services/yaml-loader.service';
import { expectNoAxeViolations } from '../../../testing/a11y';
import { themeServiceStub } from '../../../testing/theme-service.stub';
import { stubScrollIntoView } from '../../../testing/scroll-into-view';
import { ScrollStateService, type ChromeProbe } from '../../core/scroll/scroll-state.service';
import type { ChromeMode } from '../../core/scroll/scroll-state';
import { METRICS_SOURCE, type MetricsSource } from '../../core/scroll/metrics-source';
import { ConfiguratorPageComponent } from './configurator-page.component';
import { ConfiguratorStore } from './configurator.store';

const SECTION_NAV = [
  '01 Metadata',
  '02 Settings',
  '03 Categories',
  '04 Applications',
  '05 Bookmarks',
  '06 Data',
];
const SECTION_HEADINGS = [
  'Metadata',
  'Settings',
  'Categories',
  'Applications',
  'Bookmarks',
  'Data',
];
const SECTION_IDS = ['metadata', 'settings', 'categories', 'applications', 'bookmarks', 'data'];

/**
 * A real `URL` with the blob helpers replaced: the header's `NgOptimizedImage` builds a `new URL(...)`
 * while it renders, so a bare `{ createObjectURL }` object in its place breaks the page.
 */
function stubUrlStatics(createObjectURL: () => string, revokeObjectURL: (url: string) => void) {
  return class StubUrl extends URL {
    static override createObjectURL = createObjectURL;
    static override revokeObjectURL = revokeObjectURL;
  };
}

describe('ConfiguratorPageComponent', () => {
  const originalFetchDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  const originalUrlDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'URL');
  const draft = signal<DashboardConfig>({
    ...DEFAULT_DASHBOARD_CONFIG,
    metadata: { ...DEFAULT_DASHBOARD_CONFIG.metadata },
    categories: [{ id: 'media', name: 'Media' }],
    applications: [
      {
        id: 'plex',
        name: 'Plex',
        description: 'Media server',
        url: 'https://plex.example.test',
        icon: { type: 'name' as const, value: 'plex' },
        category: 'media',
        openNewTab: true,
        tags: [],
        favorite: false,
        healthCheck: false,
      },
    ],
    bookmarks: [],
  });
  const validationErrors = signal([
    { path: ['applications', '0', 'category'], message: "Category 'missing' does not exist." },
  ]);
  const yamlCodec = { serialize: vi.fn(() => 'metadata:\n  title: Mando\n') };
  const logger = { error: vi.fn() };
  const notifications = { success: vi.fn(), error: vi.fn() };
  const configWrite = {
    hasToken: vi.fn(() => false),
    setToken: vi.fn(),
    save: vi.fn(),
    getCapabilities: vi.fn(),
    listBackups: vi.fn(),
    readBackup: vi.fn(),
    deleteBackup: vi.fn(),
  };
  const appService = { initializeConfig: vi.fn() };
  const yamlLoader = {
    mountedPath: '/config/dashboard.yaml',
    refreshMountedConfig: vi.fn<() => Observable<MountedConfigResult>>(),
    rereadMountedConfig: vi.fn<() => Observable<MountedConfigResult>>(),
  };
  const isDirty = signal(false);
  const canReloadSavedConfig = signal(false);
  const savedConfig = signal<DashboardConfig | undefined>(undefined);

  const store = {
    baseVersion: 'v1' as string | null | undefined,
    conflict: signal<{ version: string | null } | null>(null),
    rebase: vi.fn(),
    draft,
    isDirty,
    canReloadSavedConfig,
    savedConfig,
    unsavedCount: signal(0),
    restoredFrom: signal(null),
    justSaved: signal(false),
    discard: vi.fn(),
    restoreBackup: vi.fn(),
    validationErrors,
    updateMetadata: vi.fn(),
    updateSettings: vi.fn(),
    addCategory: vi.fn(),
    addApplication: vi.fn(),
    addBookmark: vi.fn(),
    updateCategory: vi.fn(),
    updateApplication: vi.fn(),
    updateBookmark: vi.fn(),
    removeCategory: vi.fn(),
    removeApplication: vi.fn(),
    removeBookmark: vi.fn(),
    moveCategory: vi.fn(),
    moveApplication: vi.fn(),
    moveBookmark: vi.fn(),
    validate: vi.fn(() => false),
    toDashboardConfig: vi.fn((): DashboardConfig | undefined => undefined),
    startEmpty: vi.fn(),
    reloadSavedConfig: vi.fn(),
    importLocalYaml: vi.fn(),
    markSaved: vi.fn(),
    reportServerValidationErrors: vi.fn(),
  };

  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
    vi.restoreAllMocks();

    if (originalFetchDescriptor) {
      Object.defineProperty(globalThis, 'fetch', originalFetchDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'fetch');
    }

    if (originalUrlDescriptor) {
      Object.defineProperty(globalThis, 'URL', originalUrlDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'URL');
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    validationErrors.set([
      { path: ['applications', '0', 'category'], message: "Category 'missing' does not exist." },
    ]);
    store.validate.mockReturnValue(false);
    store.toDashboardConfig.mockReturnValue(undefined);
    canReloadSavedConfig.set(false);
    isDirty.set(true);
    configWrite.hasToken.mockReturnValue(false);
    configWrite.getCapabilities.mockReturnValue(
      of({ reachable: true, write: true, hasBackups: false }),
    );
    yamlLoader.refreshMountedConfig.mockReturnValue(of({ status: 'unavailable', message: 'n/a' }));
    yamlLoader.rereadMountedConfig.mockReturnValue(of({ status: 'unavailable', message: 'n/a' }));
  });

  function defaultProviders() {
    return [
      { provide: ConfiguratorStore, useValue: store },
      { provide: AppService, useValue: appService },
      { provide: ThemeService, useValue: themeServiceStub() },
      {
        provide: MetadataService,
        useValue: { metadata: signal(DEFAULT_DASHBOARD_CONFIG.metadata) },
      },
      { provide: YamlLoaderService, useValue: yamlLoader },
      { provide: ConfigWriteService, useValue: configWrite },
    ];
  }

  function exportProviders() {
    return [
      { provide: YamlCodecService, useValue: yamlCodec },
      { provide: LoggerService, useValue: logger },
      { provide: NotificationService, useValue: notifications },
      { provide: ConfigWriteService, useValue: configWrite },
      ConfigExportService,
    ];
  }

  it('renders the page header itself, ahead of the main landmark', async () => {
    await render(ConfiguratorPageComponent, {
      providers: defaultProviders(),
    });

    const banner = screen.getByRole('banner');
    const main = screen.getByRole('main');

    expect(banner).toHaveTextContent(DEFAULT_DASHBOARD_CONFIG.metadata.title);
    expect(banner.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(main).not.toContainElement(banner);
    expect(screen.getByRole('button', { name: /^Change theme, current:/ })).toBeInTheDocument();
  });

  it('does not offer to reload when there is no saved configuration', async () => {
    await render(ConfiguratorPageComponent, {
      providers: defaultProviders(),
    });

    expect(screen.queryByRole('button', { name: 'Reload saved' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start empty' })).toBeInTheDocument();
    expect(screen.getByLabelText('Import YAML')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/mounted/i);
  });

  it('starts empty, reloads the saved configuration and imports a YAML file from the Data section', async () => {
    const user = userEvent.setup();
    canReloadSavedConfig.set(true);
    await render(ConfiguratorPageComponent, {
      providers: defaultProviders(),
    });

    await user.click(screen.getByRole('button', { name: 'Start empty' }));
    await user.click(screen.getByRole('button', { name: 'Reload saved' }));
    await user.upload(
      screen.getByLabelText('Import YAML'),
      new File(['metadata:\n  title: Imported\n'], 'dashboard.yaml', { type: 'text/yaml' }),
    );

    expect(store.startEmpty).toHaveBeenCalledOnce();
    expect(store.reloadSavedConfig).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(store.importLocalYaml).toHaveBeenCalledWith('metadata:\n  title: Imported\n'),
    );
  });

  it('edits schema-backed metadata and settings fields from accessible controls', async () => {
    const user = userEvent.setup();
    await render(ConfiguratorPageComponent, {
      providers: defaultProviders(),
    });

    await user.clear(screen.getByLabelText('Dashboard description'));
    await user.type(screen.getByLabelText('Dashboard description'), 'Updated description');
    await user.clear(screen.getByLabelText('Items per row'));
    await user.type(screen.getByLabelText('Items per row'), '6');
    await user.click(screen.getByRole('switch', { name: 'Show date' }));
    await user.click(screen.getByRole('switch', { name: 'YouTube' }));

    expect(store.updateMetadata).toHaveBeenLastCalledWith({ description: 'Updated description' });
    expect(store.updateSettings).toHaveBeenCalledWith({ itemsPerRow: 6 });
    expect(store.updateSettings).toHaveBeenCalledWith({ showDate: true });
    expect(store.updateSettings).toHaveBeenCalledWith({ searchEngines: ['youtube'] });
  });

  it('blocks copy and download when the draft is invalid', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Copy YAML' }));
    await user.click(screen.getByRole('button', { name: 'Download YAML' }));

    expect(store.toDashboardConfig).toHaveBeenCalledTimes(2);
    expect(yamlCodec.serialize).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
    expect(notifications.success).not.toHaveBeenCalled();
  });

  it('copies canonical YAML and confirms the successful browser-only export', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    const fetch = vi.fn();
    store.toDashboardConfig.mockReturnValue(draft());
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fetch });
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Copy YAML' }));

    expect(yamlCodec.serialize).toHaveBeenCalledWith(draft());
    expect(writeText).toHaveBeenCalledWith('metadata:\n  title: Mando\n');
    expect(notifications.success).toHaveBeenCalledWith('YAML copied to the clipboard.');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('downloads canonical YAML as dashboard.yaml and confirms no server write', async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => 'blob:dashboard');
    const revokeObjectURL = vi.fn();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const fetch = vi.fn();
    store.toDashboardConfig.mockReturnValue(draft());
    Object.defineProperty(globalThis, 'URL', {
      configurable: true,
      value: stubUrlStatics(createObjectURL, revokeObjectURL),
    });
    Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fetch });
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Download YAML' }));

    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalledOnce();
    expect(notifications.success).toHaveBeenCalledWith('YAML downloaded as dashboard.yaml.');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not attempt a server save or prompt for a token when the draft is invalid', async () => {
    const user = userEvent.setup();
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(configWrite.save).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Write token')).not.toBeInTheDocument();
  });

  it('speaks of this browser, not the server, in the demo', async () => {
    const user = userEvent.setup();
    store.toDashboardConfig.mockReturnValue(draft());
    configWrite.hasToken.mockReturnValue(true);
    configWrite.save.mockReturnValue(of({ status: 'saved' }));
    await render(ConfiguratorPageComponent, {
      providers: [
        ...defaultProviders(),
        ...exportProviders(),
        { provide: DemoService, useValue: { isDemo: signal(true) } },
      ],
    });

    expect(document.body).toHaveTextContent('Previous versions kept in this browser when you save');
    expect(document.body).not.toHaveTextContent(/the server/);

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(notifications.success).toHaveBeenCalledWith('Configuration saved in this browser.'),
    );
  });

  describe('when the server has no write token', () => {
    it('disables Save, says why, and leaves Copy and Download available', async () => {
      const user = userEvent.setup();
      configWrite.getCapabilities.mockReturnValue(
        of({ reachable: true, write: false, hasBackups: false }),
      );
      store.toDashboardConfig.mockReturnValue(draft());
      await render(ConfiguratorPageComponent, {
        providers: [...defaultProviders(), ...exportProviders()],
      });

      const save = screen.getByRole('button', { name: 'Save' });
      expect(save).toBeDisabled();
      expect(save).toHaveAccessibleDescription(/CONFIG_WRITE_TOKEN/);
      expect(screen.getByRole('button', { name: 'Copy YAML' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Download YAML' })).toBeEnabled();

      await user.click(save);

      expect(configWrite.save).not.toHaveBeenCalled();
      expect(screen.queryByLabelText('Write token')).not.toBeInTheDocument();
    });

    it.each([
      ['has a write token', of(true)],
      ['has not answered yet', NEVER],
    ])('keeps Save available and says nothing while the server %s', async (_label, capability) => {
      configWrite.getCapabilities.mockReturnValue(capability);
      await render(ConfiguratorPageComponent, {
        providers: [...defaultProviders(), ...exportProviders()],
      });

      expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
      expect(screen.queryByText(/CONFIG_WRITE_TOKEN on the server/)).not.toBeInTheDocument();
    });
  });

  describe('revealing the errors', () => {
    const scrollIntoView = vi.fn();

    beforeEach(() => {
      scrollIntoView.mockClear();
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        configurable: true,
        value: scrollIntoView,
      });
    });

    afterEach(() => {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    });

    it.each(['Copy YAML', 'Download YAML', 'Save'])(
      'scrolls the error summary into view when %s finds an invalid draft',
      async (action) => {
        const user = userEvent.setup();
        await render(ConfiguratorPageComponent, {
          providers: [...defaultProviders(), ...exportProviders()],
        });

        await user.click(screen.getByRole('button', { name: action }));

        await waitFor(() => expect(scrollIntoView).toHaveBeenCalledOnce());
        expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('alert'));
      },
    );

    it('scrolls the error summary into view when the server rejects the configuration', async () => {
      const user = userEvent.setup();
      store.toDashboardConfig.mockReturnValue(draft());
      configWrite.hasToken.mockReturnValue(true);
      configWrite.save.mockReturnValue(
        of({ status: 'invalid', errors: [{ path: ['metadata', 'title'], message: 'Bad title.' }] }),
      );
      await render(ConfiguratorPageComponent, {
        providers: [...defaultProviders(), ...exportProviders()],
      });

      await user.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledOnce());
      expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('alert'));
    });

    it('does not scroll when the draft is valid and the export goes through', async () => {
      const user = userEvent.setup();
      store.toDashboardConfig.mockReturnValue(draft());
      validationErrors.set([]);
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: vi.fn().mockResolvedValue(undefined) },
      });
      await render(ConfiguratorPageComponent, {
        providers: [...defaultProviders(), ...exportProviders()],
      });

      await user.click(screen.getByRole('button', { name: 'Copy YAML' }));

      await waitFor(() => expect(notifications.success).toHaveBeenCalled());
      expect(scrollIntoView).not.toHaveBeenCalled();
    });
  });

  it('prompts for a write token before the first server save', async () => {
    const user = userEvent.setup();
    store.validate.mockReturnValue(true);
    store.toDashboardConfig.mockReturnValue(draft());
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByLabelText('Write token')).toBeInTheDocument();
    expect(configWrite.save).not.toHaveBeenCalled();
  });

  it('shows the token panel with a password field, help naming CONFIG_WRITE_TOKEN, and both actions', async () => {
    const user = userEvent.setup();
    store.toDashboardConfig.mockReturnValue(draft());
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    const token = screen.getByLabelText('Write token');
    expect(token).toHaveAttribute('type', 'password');
    expect(token).toHaveAttribute('autocomplete', 'off');
    expect(token).toHaveAccessibleDescription(/CONFIG_WRITE_TOKEN/);
    expect(screen.getByRole('button', { name: 'Save token & save' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });

  it('closes the token panel on Cancel without storing or saving anything, and forgets what was typed', async () => {
    const user = userEvent.setup();
    store.toDashboardConfig.mockReturnValue(draft());
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.type(screen.getByLabelText('Write token'), 'half-typed');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByLabelText('Write token')).not.toBeInTheDocument();
    expect(configWrite.setToken).not.toHaveBeenCalled();
    expect(configWrite.save).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByLabelText('Write token')).toHaveValue('');
  });

  it('keeps the only Save outside the sections, after Data', async () => {
    await render(ConfiguratorPageComponent, { providers: defaultProviders() });

    const data = document.getElementById('section-data') as HTMLElement;
    const save = screen.getByRole('button', { name: 'Save' });

    expect(
      within(data)
        .getAllByRole('button')
        .map((button) => button.textContent?.trim()),
    ).toEqual(['Start empty', 'Copy YAML', 'Download YAML']);
    expect(data).not.toContainElement(save);
    expect(data.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('lists the backups after the first save, without a reload', async () => {
    const user = userEvent.setup();
    store.toDashboardConfig.mockReturnValue(draft());
    configWrite.hasToken.mockReturnValue(true);
    configWrite.save.mockReturnValue(of({ status: 'saved' }));
    configWrite.listBackups.mockReturnValue(of({ status: 'ok', value: [] }));
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });
    expect(screen.getByText('No backups yet')).toBeInTheDocument();
    configWrite.getCapabilities.mockReturnValue(
      of({ reachable: true, write: true, hasBackups: true }),
    );

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(configWrite.listBackups).toHaveBeenCalledOnce());
  });

  it('throws the unsaved changes away on Discard, closing the token prompt', async () => {
    const user = userEvent.setup();
    store.toDashboardConfig.mockReturnValue(draft());
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(screen.getByRole('button', { name: 'Discard' }));

    expect(store.discard).toHaveBeenCalledOnce();
    expect(screen.queryByLabelText('Write token')).not.toBeInTheDocument();
  });

  it('says the previous version became a backup when saving over an existing file', async () => {
    const user = userEvent.setup();
    canReloadSavedConfig.set(true);
    store.toDashboardConfig.mockReturnValue(draft());
    configWrite.hasToken.mockReturnValue(true);
    configWrite.save.mockReturnValue(of({ status: 'saved' }));
    isDirty.set(true);
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(notifications.success).toHaveBeenCalledWith(
      'Configuration saved. The previous version is now the latest backup.',
    );
  });

  it('keeps the draft unsaved when it was edited while the save was in flight', async () => {
    const user = userEvent.setup();
    const original = draft();
    store.toDashboardConfig.mockReturnValue(original);
    configWrite.hasToken.mockReturnValue(true);
    configWrite.save.mockImplementation(() => {
      draft.set({ ...original });
      return of({ status: 'saved' });
    });
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(notifications.success).toHaveBeenCalledWith('Configuration saved to the server.');
    expect(store.markSaved).not.toHaveBeenCalled();
    configWrite.save.mockReset();
    draft.set(original);
  });

  it('keeps the write-token prompt free of detectable AXE violations', async () => {
    const user = userEvent.setup();
    store.validate.mockReturnValue(true);
    store.toDashboardConfig.mockReturnValue(draft());
    const view = await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByLabelText('Write token')).toBeInTheDocument();

    await expectNoAxeViolations(view.container);
  });

  it('stores the entered token and saves once confirmed', async () => {
    const user = userEvent.setup();
    store.validate.mockReturnValue(true);
    store.toDashboardConfig.mockReturnValue(draft());
    configWrite.save.mockReturnValue(of({ status: 'saved' }));
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.type(screen.getByLabelText('Write token'), 'shared-secret');
    await user.click(screen.getByRole('button', { name: 'Save token & save' }));

    expect(configWrite.setToken).toHaveBeenCalledWith('shared-secret');
    expect(configWrite.save).toHaveBeenCalledWith(draft(), 'v1');
    await waitFor(() => expect(store.markSaved).toHaveBeenCalledOnce());
    expect(notifications.success).toHaveBeenCalledWith('Configuration saved to the server.');
    expect(screen.queryByLabelText('Write token')).not.toBeInTheDocument();
  });

  it('saves directly without prompting when a token is already stored', async () => {
    const user = userEvent.setup();
    store.validate.mockReturnValue(true);
    store.toDashboardConfig.mockReturnValue(draft());
    configWrite.hasToken.mockReturnValue(true);
    configWrite.save.mockReturnValue(of({ status: 'saved' }));
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.queryByLabelText('Write token')).not.toBeInTheDocument();
    await waitFor(() => expect(configWrite.save).toHaveBeenCalledWith(draft(), 'v1'));
    await waitFor(() => expect(store.markSaved).toHaveBeenCalledOnce());
    expect(appService.initializeConfig).not.toHaveBeenCalled();
  });

  it('refreshes the live dashboard config after a successful save', async () => {
    const user = userEvent.setup();
    const freshConfig = { ...draft(), metadata: { ...draft().metadata, title: 'Refreshed' } };
    store.validate.mockReturnValue(true);
    store.toDashboardConfig.mockReturnValue(draft());
    configWrite.hasToken.mockReturnValue(true);
    configWrite.save.mockReturnValue(of({ status: 'saved' }));
    yamlLoader.refreshMountedConfig.mockReturnValue(of({ status: 'valid', config: freshConfig }));
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(appService.initializeConfig).toHaveBeenCalledWith(freshConfig));
  });

  it('reopens the token prompt and surfaces the rejection when the server refuses the token', async () => {
    const user = userEvent.setup();
    store.validate.mockReturnValue(true);
    store.toDashboardConfig.mockReturnValue(draft());
    configWrite.hasToken.mockReturnValue(true);
    configWrite.save.mockReturnValue(
      of({ status: 'unauthorized', message: 'The write token was rejected.' }),
    );
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(notifications.error).toHaveBeenCalledWith('The write token was rejected.'),
    );
    await waitFor(() => expect(screen.getByLabelText('Write token')).toBeInTheDocument());
    expect(store.markSaved).not.toHaveBeenCalled();
  });

  it('surfaces a plain save error notification without touching the draft', async () => {
    const user = userEvent.setup();
    store.validate.mockReturnValue(true);
    store.toDashboardConfig.mockReturnValue(draft());
    configWrite.hasToken.mockReturnValue(true);
    configWrite.save.mockReturnValue(of({ status: 'error', message: 'Disk full.' }));
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(notifications.error).toHaveBeenCalledWith('Disk full.'));
    expect(store.markSaved).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Write token')).not.toBeInTheDocument();
  });

  it('reports server-side validation errors through the same error summary', async () => {
    const user = userEvent.setup();
    const errors = [{ path: ['applications', '0', 'category'], message: "Category 'x' missing." }];
    store.validate.mockReturnValue(true);
    store.toDashboardConfig.mockReturnValue(draft());
    configWrite.hasToken.mockReturnValue(true);
    configWrite.save.mockReturnValue(of({ status: 'invalid', errors }));
    await render(ConfiguratorPageComponent, {
      providers: [...defaultProviders(), ...exportProviders()],
    });

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(store.reportServerValidationErrors).toHaveBeenCalledWith(errors));
    expect(notifications.error).toHaveBeenCalled();
  });

  it('associates application icon validation feedback with the selected icon value field', async () => {
    validationErrors.set([
      { path: ['applications', '0', 'icon', 'value'], message: 'Icon value cannot be empty.' },
    ]);
    await render(ConfiguratorPageComponent, {
      providers: defaultProviders(),
    });

    expect(screen.getByLabelText('Icon name for Plex')).toHaveAttribute(
      'aria-describedby',
      'application-icon-name-help-0 error-applications-0-icon-value',
    );
    expect(screen.getByText('Icon value cannot be empty.', { selector: 'p' })).toHaveAttribute(
      'id',
      'error-applications-0-icon-value',
    );
    expect(screen.getByRole('link', { name: 'Icon value cannot be empty.' })).toHaveAttribute(
      'href',
      `${window.location.pathname}#field-applications-0-icon-value`,
    );
  });

  it('edits how many backups to keep, and keeps an emptied field from meaning none', async () => {
    const user = userEvent.setup();
    await render(ConfiguratorPageComponent, {
      providers: defaultProviders(),
    });
    const field = screen.getByLabelText('Backups to keep');

    await user.clear(field);
    expect(store.updateSettings).toHaveBeenLastCalledWith({ backups: NaN });

    await user.type(field, '7');
    expect(store.updateSettings).toHaveBeenLastCalledWith({ backups: 7 });
  });

  it('associates a settings validation error with its field', async () => {
    validationErrors.set([
      { path: ['settings', 'itemsPerRow'], message: 'Items per row must be between 1 and 10.' },
    ]);
    await render(ConfiguratorPageComponent, {
      providers: defaultProviders(),
    });

    const field = screen.getByLabelText(/Items per row/);
    expect(field).toHaveAccessibleDescription(
      'Items per row must be between 1 and 10. Used by the horizontal layout only.',
    );
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(
      screen.getByText('Items per row must be between 1 and 10.', { selector: 'p' }),
    ).toHaveAttribute('id', 'error-settings-itemsPerRow');
    expect(
      screen.getByRole('link', { name: 'Items per row must be between 1 and 10.' }),
    ).toHaveAttribute('href', `${window.location.pathname}#field-settings-itemsPerRow`);
  });

  it('renders labeled settings fields and associates an actionable error summary with invalid fields', async () => {
    await render(ConfiguratorPageComponent, {
      providers: defaultProviders(),
    });

    expect(screen.getByRole('heading', { name: 'Configuration editor' })).toBeInTheDocument();
    expect(screen.getByLabelText('Dashboard title')).toHaveValue('Mando');
    expect(screen.getByRole('button', { name: /\d+ themes/ })).toHaveTextContent('Dark');
    expect(screen.getByRole('alert')).toHaveTextContent("Category 'missing' does not exist.");
    expect(screen.getByLabelText('Application category for Plex')).toHaveAttribute(
      'aria-describedby',
      'error-applications-0-category',
    );
    expect(
      screen.getByRole('link', { name: "Category 'missing' does not exist." }),
    ).toHaveAttribute('href', `${window.location.pathname}#field-applications-0-category`);
  });

  describe('error summary links', () => {
    const scrollIntoView = vi.fn();

    beforeEach(() => {
      scrollIntoView.mockClear();
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        configurable: true,
        value: scrollIntoView,
      });
    });

    afterEach(() => {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      window.history.pushState({}, '', '/');
    });

    it('keep the configurator path in front of the anchor, so they never resolve against the app root', async () => {
      window.history.pushState({}, '', '/configure');
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });

      expect(
        screen.getByRole('link', { name: "Category 'missing' does not exist." }),
      ).toHaveAttribute('href', '/configure#field-applications-0-category');
    });

    it('take the user to the section of an error whose field does not exist, without leaving the page', async () => {
      const user = userEvent.setup();
      validationErrors.set([
        { path: ['categories'], message: 'At least one category is required.' },
      ]);
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });
      const address = window.location.href;

      await user.click(screen.getByRole('link', { name: 'At least one category is required.' }));

      expect(scrollIntoView).toHaveBeenCalledOnce();
      expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('section-categories'));
      expect(screen.getByRole('heading', { name: 'Categories' })).toHaveFocus();
      expect(window.location.href).toBe(address);
    });
  });

  it('keeps the editor keyboard-accessible and free of detectable AXE violations', async () => {
    const user = userEvent.setup();
    const view = await render(ConfiguratorPageComponent, {
      providers: defaultProviders(),
    });

    await user.tab();
    expect(screen.getByRole('link', { name: 'Open configurator' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: /^Change theme, current:/ })).toHaveFocus();
    // The section navigation precedes the content it navigates, as it does on screen.
    for (const name of SECTION_NAV) {
      await user.tab();
      expect(screen.getByRole('link', { name })).toHaveFocus();
    }
    await user.tab();
    expect(screen.getByRole('link', { name: "Category 'missing' does not exist." })).toHaveFocus();

    await expectNoAxeViolations(view.container);
  });

  it('writes bookmark URL edits through the typed draft store', async () => {
    const user = userEvent.setup();
    draft.set({
      ...draft(),
      bookmarks: [
        {
          id: 'docs',
          name: 'Docs',
          description: '',
          url: 'https://docs.example.test',
          icon: { type: 'initials', value: 'DO' },
          openNewTab: true,
          tags: [],
        },
      ],
    });
    await render(ConfiguratorPageComponent, {
      providers: defaultProviders(),
    });

    const url = screen.getByLabelText('Bookmark URL for Docs');
    await user.clear(url);
    await user.type(url, 'https://handbook.example.test');

    expect(store.updateBookmark).toHaveBeenLastCalledWith(0, {
      url: 'https://handbook.example.test',
    });
  });

  describe('page layout', () => {
    it('presents the page heading and its description', async () => {
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });
      expect(screen.getByRole('heading', { name: 'Configuration editor' })).toBeInTheDocument();
      expect(screen.getByText(/Your changes remain in this browser/)).toBeInTheDocument();
    });

    it('lists the seven numbered sections in the side navigation, in order', async () => {
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });

      const nav = screen.getByRole('navigation', { name: 'Configurator sections' });
      const items = within(nav).getAllByRole('link');

      expect(items.map((item) => item.textContent?.replace(/\s+/g, ' ').trim())).toEqual(
        SECTION_NAV,
      );
    });

    it('renders each section as a region labelled by its heading, in the navigation order', async () => {
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });

      const nav = screen.getByRole('navigation', { name: 'Configurator sections' });
      let previous: HTMLElement | undefined;

      within(nav)
        .getAllByRole('link')
        .forEach((link, index) => {
          const section = document.getElementById(link.getAttribute('href')?.split('#')[1] ?? '');
          expect(section, SECTION_NAV[index]).toBeInstanceOf(HTMLElement);
          if (!section) return;

          const heading = document.getElementById(section.getAttribute('aria-labelledby') ?? '');
          expect(heading).toHaveTextContent(SECTION_HEADINGS[index]);
          expect(within(section).queryByText(`0${index + 1}`)).not.toBeInTheDocument();
          if (previous) {
            expect(
              previous.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING,
            ).toBeTruthy();
          }
          previous = section;
        });
    });

    it('points the section links at the configurator page itself, not at the app root', async () => {
      window.history.pushState({}, '', '/configure');
      try {
        await render(ConfiguratorPageComponent, { providers: defaultProviders() });

        const nav = screen.getByRole('navigation', { name: 'Configurator sections' });
        expect(
          within(nav)
            .getAllByRole('link')
            .map((link) => link.getAttribute('href')),
        ).toEqual(SECTION_IDS.map((id) => `/configure#section-${id}`));
      } finally {
        window.history.pushState({}, '', '/');
      }
    });

    describe('navigating to a section', () => {
      const scrollIntoView = vi.fn();

      beforeEach(() => {
        scrollIntoView.mockClear();
        // jsdom has no layout and does not implement scrolling.
        Object.defineProperty(Element.prototype, 'scrollIntoView', {
          configurable: true,
          writable: true,
          value: scrollIntoView,
        });
      });

      afterEach(() => {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      });

      it('scrolls the section into view and focuses its heading, without leaving the page', async () => {
        const user = userEvent.setup();
        await render(ConfiguratorPageComponent, { providers: defaultProviders() });
        const address = window.location.href;

        await user.click(screen.getByRole('link', { name: '04 Applications' }));

        expect(scrollIntoView).toHaveBeenCalledOnce();
        expect(scrollIntoView.mock.contexts[0]).toBe(
          document.getElementById('section-applications'),
        );
        expect(screen.getByRole('heading', { name: 'Applications' })).toHaveFocus();
        expect(window.location.href).toBe(address);
      });
    });
  });

  describe('sticky header', () => {
    const mode: WritableSignal<ChromeMode> = signal('static');
    const dispose = vi.fn();
    const register = vi.fn((_probe: ChromeProbe) => ({ mode: mode.asReadonly(), dispose }));

    beforeEach(() => {
      mode.set('static');
      register.mockClear();
      dispose.mockClear();
    });

    const renderWithDock = () =>
      render(ConfiguratorPageComponent, {
        providers: [...defaultProviders(), { provide: ScrollStateService, useValue: { register } }],
      });
    const dock = () => screen.getByRole('banner').closest<HTMLElement>('[data-dock]');
    const padding = () => getComputedStyle(screen.getByRole('banner')).paddingTop;

    it('registers with the scroll state, losing 20 px when it compacts, and is released on destroy', async () => {
      const view = await renderWithDock();

      expect(register).toHaveBeenCalledOnce();
      const probe = register.mock.calls[0][0];
      expect(probe.id).toBe('configurator-header');
      // Padding 24 → 14 on both sides.
      expect(probe.compactDelta()).toBe(20);
      expect(probe.minViewportHeight).toBe(500);

      view.fixture.destroy();
      expect(dispose).toHaveBeenCalledOnce();
    });

    it('stays at 24 px padding while static or at the top, and gains 14 px padding once scrolled', async () => {
      await renderWithDock();

      expect(dock()).toHaveAttribute('data-dock', 'static');
      expect(padding()).toBe('24px');

      mode.set('top');
      await waitFor(() => expect(dock()).toHaveAttribute('data-dock', 'top'));
      expect(padding()).toBe('24px');

      mode.set('scrolled');
      await waitFor(() => expect(dock()).toHaveAttribute('data-dock', 'scrolled'));
      expect(padding()).toBe('14px');
    });
  });

  describe('scroll-spy navigation', () => {
    const frames: (() => void)[] = [];
    const scrollListeners = new Set<() => void>();
    const metrics = { scrollY: 0, docHeight: 3000, viewportHeight: 900, now: 0 };
    const source: MetricsSource = {
      scrollY: () => metrics.scrollY,
      docHeight: () => metrics.docHeight,
      viewportHeight: () => metrics.viewportHeight,
      prefersReducedMotion: () => false,
      now: () => metrics.now,
      onScroll: (listener) => {
        scrollListeners.add(listener);
        return () => scrollListeners.delete(listener);
      },
      onLayoutChange: () => () => undefined,
      observeSize: () => () => undefined,
      requestFrame: (run) => {
        frames.push(run);
        return () => undefined;
      },
      after: () => () => undefined,
    };
    const flushFrames = () => frames.splice(0).forEach((run) => run());

    beforeEach(() => {
      frames.length = 0;
      scrollListeners.clear();
      Object.assign(metrics, { scrollY: 0, docHeight: 3000, viewportHeight: 900, now: 0 });
    });

    const renderSpied = () =>
      render(ConfiguratorPageComponent, {
        providers: [
          ...defaultProviders(),
          { provide: METRICS_SOURCE, useValue: source },
          {
            provide: ScrollStateService,
            useValue: { register: () => ({ mode: signal('static'), dispose: vi.fn() }) },
          },
        ],
      });

    /**
     * jsdom has no layout: give each section the top edge it would have in the viewport. Sections left out
     * are far below it.
     */
    const placeSections = (tops: Record<string, number>) => {
      for (const id of SECTION_IDS) {
        const element = document.getElementById(`section-${id}`);
        const top = tops[id] ?? 5000;
        if (element) element.getBoundingClientRect = () => ({ top }) as DOMRect;
      }
    };
    const scrollTo = (scrollY: number) => {
      metrics.scrollY = scrollY;
      scrollListeners.forEach((listener) => listener());
      flushFrames();
    };
    const currentItems = () =>
      within(screen.getByRole('navigation', { name: 'Configurator sections' }))
        .getAllByRole('link')
        .filter((link) => link.getAttribute('aria-current') === 'true')
        .map((link) => link.textContent?.replace(/\s+/g, ' ').trim());

    it('marks the first section as current before anything is measured', async () => {
      await renderSpied();

      expect(currentItems()).toEqual(['01 Metadata']);
    });

    it('marks exactly the last section whose top has passed 140 px as current', async () => {
      await renderSpied();
      flushFrames();
      placeSections({ metadata: -500, settings: 100, categories: 520 });

      scrollTo(600);

      await waitFor(() => expect(currentItems()).toEqual(['02 Settings']));
    });

    it('marks the last section as current at the bottom of the page even though its top is below 140 px', async () => {
      await renderSpied();
      flushFrames();
      placeSections({ bookmarks: -300, data: 400 });

      scrollTo(2100);

      await waitFor(() => expect(currentItems()).toEqual(['06 Data']));
    });

    it('measures only in an animation frame, never inside the scroll event', async () => {
      await renderSpied();
      flushFrames();
      placeSections({ metadata: -900, settings: 100, categories: 520 });

      metrics.scrollY = 600;
      scrollListeners.forEach((listener) => listener());
      expect(currentItems()).toEqual(['01 Metadata']);

      flushFrames();
      await waitFor(() => expect(currentItems()).toEqual(['02 Settings']));
    });

    it('stops listening to the scroll when the page is destroyed', async () => {
      const view = await renderSpied();
      expect(scrollListeners.size).toBeGreaterThan(0);

      view.fixture.destroy();

      expect(scrollListeners.size).toBe(0);
    });

    describe('as a chip bar (up to 900 px wide)', () => {
      const originalWidth = window.innerWidth;
      const resizeTo = (width: number) =>
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });

      afterEach(() => {
        resizeTo(originalWidth);
        document.documentElement.style.removeProperty('scroll-padding-top');
      });

      const list = () =>
        within(screen.getByRole('navigation', { name: 'Configurator sections' })).getByRole('list');

      it('scrolls the row sideways on the vertical wheel and fades only the side that overflows', async () => {
        await renderSpied();
        Object.defineProperty(list(), 'scrollWidth', { configurable: true, value: 614 });
        Object.defineProperty(list(), 'clientWidth', { configurable: true, value: 350 });

        fireEvent.scroll(list());
        expect(list()).toHaveAttribute('data-fade', 'end');

        fireEvent.wheel(list(), { deltaY: 100 });
        expect(list().scrollLeft).toBe(100);
        fireEvent.scroll(list());
        expect(list()).toHaveAttribute('data-fade', 'both');
      });

      it('treats a section as reached 200 px from the top instead of 140 px', async () => {
        await renderSpied();
        flushFrames();
        placeSections({ metadata: -900, settings: 180, categories: 520 });

        scrollTo(300);
        await waitFor(() => expect(currentItems()).toEqual(['01 Metadata']));

        resizeTo(800);
        scrollTo(301);
        await waitFor(() => expect(currentItems()).toEqual(['02 Settings']));
      });

      it('leaves sections 20 px under the header on a wide page and clear of the bar on a narrow one', async () => {
        await renderSpied();
        const nav = screen.getByRole('navigation', { name: 'Configurator sections' });
        nav.getBoundingClientRect = () => ({ top: 96, bottom: 150, height: 54 }) as DOMRect;
        document.documentElement.style.scrollPaddingTop = '87px';
        const margin = () =>
          document
            .getElementById('section-metadata')
            ?.closest<HTMLElement>('[style*="section-margin"]')
            ?.style.getPropertyValue('--section-margin');

        flushFrames();
        await waitFor(() => expect(margin()).toBe('20px'));

        resizeTo(800);
        scrollTo(10);
        // Stuck bar bottom (96 + 54) + 16 of air, minus the 87 px the header's scroll padding already covers.
        await waitFor(() => expect(margin()).toBe('79px'));
      });
    });

    describe('with the layout of the active configuration', () => {
      const originalWidth = window.innerWidth;
      const resizeTo = (width: number) =>
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
      afterEach(() => {
        resizeTo(originalWidth);
        document.documentElement.style.removeProperty('scroll-padding-top');
      });

      const renderWith = (layout: WritableSignal<DashboardLayout>) =>
        render(ConfiguratorPageComponent, {
          providers: [
            ...defaultProviders(),
            ...exportProviders(),
            { provide: METRICS_SOURCE, useValue: source },
            {
              provide: ScrollStateService,
              useValue: { register: () => ({ mode: signal('static'), dispose: vi.fn() }) },
            },
            {
              provide: SettingsService,
              useValue: { settings: signal(DEFAULT_DASHBOARD_CONFIG.settings), layout },
            },
          ],
        });
      const rail = () => screen.queryByRole('complementary', { name: 'Configurator' });

      it.each(['horizontal', 'vertical'] as const)(
        'draws the same six sections with the %s layout',
        async (layout) => {
          await renderWith(signal(layout));

          const sections = SECTION_IDS.map((id) => document.getElementById(`section-${id}`));

          expect(sections.every(Boolean)).toBe(true);
          expect(
            sections.map((section) => section?.querySelector('h2')?.textContent?.trim()),
          ).toEqual(SECTION_HEADINGS);
          expect(screen.getByLabelText('Dashboard title')).toBeInTheDocument();
          expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute(
            'id',
            'configurator-save',
          );
        },
      );

      it('draws the header and the side navigation, and no rail, with the horizontal layout', async () => {
        await renderWith(signal('horizontal'));

        expect(screen.getByRole('banner')).toBeInTheDocument();
        expect(rail()).not.toBeInTheDocument();
      });

      it('draws the rail, and no header band, with the vertical layout', async () => {
        await renderWith(signal('vertical'));

        expect(rail()).toBeInTheDocument();
        expect(screen.queryByRole('banner')).not.toBeInTheDocument();
        expect(within(rail() as HTMLElement).getByRole('heading', { level: 1 })).toHaveTextContent(
          'Configuration editor',
        );
      });

      it('follows the active layout, not the one in the draft', async () => {
        draft.set({ ...draft(), settings: { ...draft().settings, layout: 'vertical' } });
        await renderWith(signal('horizontal'));

        expect(screen.getByRole('banner')).toBeInTheDocument();
        expect(rail()).not.toBeInTheDocument();

        draft.set({ ...draft(), settings: { ...draft().settings, layout: 'horizontal' } });
      });

      it('swaps the arrangement when the active layout changes, keeping the draft and its fields', async () => {
        const layout = signal<DashboardLayout>('horizontal');
        await renderWith(layout);
        expect(rail()).not.toBeInTheDocument();

        layout.set('vertical');

        await waitFor(() => expect(rail()).toBeInTheDocument());
        expect(screen.queryByRole('banner')).not.toBeInTheDocument();
        expect(screen.getByLabelText('Dashboard title')).toHaveValue(draft().metadata.title);
      });

      describe('when a save changes the layout', () => {
        let layout: WritableSignal<DashboardLayout>;
        /** Where the Settings section is: 100 px from the top (inside the 140 px floor) before the swap, 60 px after it. */
        const tops = { settings: 100 };
        const save = () => screen.getByRole('button', { name: 'Save' });

        beforeEach(() => {
          layout = signal<DashboardLayout>('horizontal');
          tops.settings = 100;
          store.toDashboardConfig.mockReturnValue(draft());
          configWrite.hasToken.mockReturnValue(true);
          configWrite.save.mockReturnValue(of({ status: 'saved' }));
          yamlLoader.refreshMountedConfig.mockReturnValue(
            of({
              status: 'valid',
              config: { ...draft(), settings: { ...draft().settings, layout: 'vertical' } },
            }),
          );
          appService.initializeConfig.mockImplementation(() => {
            tops.settings = 60;
            layout.set('vertical');
          });
          vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
          // The elements the swap creates have no stubbed box: they sit where the new arrangement puts them.
          vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
            this: Element,
          ) {
            return { top: this.id === 'section-settings' ? tops.settings : 5000 } as DOMRect;
          });
        });

        afterEach(() => {
          appService.initializeConfig.mockReset();
          Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
          document.documentElement.style.removeProperty('scroll-padding-top');
        });

        /** The user is `scrollY` px down when Save is pressed: 900 puts Settings in view, 2100 is the bottom of the page. */
        const saveFromSettings = async (scrollY = 900, active = '02 Settings') => {
          const user = userEvent.setup();
          await renderWith(layout);
          flushFrames();
          placeSections({ metadata: -500, settings: 100, categories: 800 });
          scrollTo(scrollY);
          await waitFor(() => expect(currentItems()).toEqual([active]));
          await user.click(save());
          await waitFor(() => expect(rail()).toBeInTheDocument());
        };

        it('scrolls by the distance the section in view moved, so it stays where it was', async () => {
          await saveFromSettings();

          await waitFor(() =>
            expect(window.scrollBy).toHaveBeenCalledExactlyOnceWith({
              top: 60 - 100,
              behavior: 'instant',
            }),
          );
        });

        it('puts focus on the Save button of the new arrangement', async () => {
          await saveFromSettings();

          await waitFor(() => expect(save()).toHaveFocus());
          expect(save()).toHaveAttribute('id', 'configurator-save');
        });

        it('keeps the same section as the active item of the new navigation', async () => {
          await saveFromSettings();

          await waitFor(() => expect(currentItems()).toEqual(['02 Settings']));
        });

        it('shows only the saved notification and leaves the draft and its validation alone', async () => {
          const before = { draft: draft(), errors: validationErrors() };
          await saveFromSettings();
          await waitFor(() => expect(save()).toHaveFocus());

          expect(notifications.success).toHaveBeenCalledExactlyOnceWith(
            'Configuration saved to the server.',
          );
          expect(notifications.error).not.toHaveBeenCalled();
          expect(draft()).toBe(before.draft);
          expect(validationErrors()).toBe(before.errors);
          expect(store.updateSettings).not.toHaveBeenCalled();
        });

        /** Replaces `scrollIntoView`, which jsdom lacks, with a recorder. */
        const stubScrollIntoView = () => {
          const scrollIntoView = vi.fn();
          Object.defineProperty(Element.prototype, 'scrollIntoView', {
            configurable: true,
            value: scrollIntoView,
          });
          return scrollIntoView;
        };
        /** Lets the animation frames the page asks for run, as the browser would, until `expectation` holds. */
        const settle = (expectation: () => void) =>
          waitFor(() => {
            flushFrames();
            expectation();
          });

        it('brings the section below what the new arrangement sticks over its old spot', async () => {
          const scrollIntoView = stubScrollIntoView();
          resizeTo(390);
          // The new bar is stuck over the top 300 px; the section was 100 px from the top.
          document.documentElement.style.scrollPaddingTop = '300px';
          await saveFromSettings();

          await settle(() => expect(scrollIntoView).toHaveBeenCalledOnce());
          expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('section-settings'));
          expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
        });

        it('waits for the new arrangement to settle: what it sticks arrives frames after it renders', async () => {
          const scrollIntoView = stubScrollIntoView();
          resizeTo(390);
          await saveFromSettings();
          await settle(() => expect(window.scrollBy).toHaveBeenCalled());
          expect(scrollIntoView).not.toHaveBeenCalled();

          // The bar was not stuck yet when the section was put back; it is now, over the top 300 px.
          document.documentElement.style.scrollPaddingTop = '300px';

          await settle(() => expect(scrollIntoView).toHaveBeenCalledOnce());
          expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('section-settings'));
        });

        it('does not pull the user back when they scroll while the new arrangement settles', async () => {
          const scrollIntoView = stubScrollIntoView();
          resizeTo(390);
          await saveFromSettings();
          await settle(() => expect(window.scrollBy).toHaveBeenCalled());

          metrics.scrollY += 40;
          document.documentElement.style.scrollPaddingTop = '300px';
          for (let frame = 0; frame < 10; frame++) flushFrames();

          expect(scrollIntoView).not.toHaveBeenCalled();
        });

        it('stops waiting after a second even if the new arrangement keeps moving', async () => {
          const scrollIntoView = stubScrollIntoView();
          resizeTo(390);
          await saveFromSettings();
          await settle(() => expect(window.scrollBy).toHaveBeenCalled());

          // A header that compacts a pixel per frame never holds still.
          let padding = 100;
          const move = () => {
            document.documentElement.style.scrollPaddingTop = `${(padding += 1)}px`;
            flushFrames();
          };
          for (let frame = 0; frame < 20; frame++) move();
          expect(scrollIntoView).not.toHaveBeenCalled();

          metrics.now = 1100;
          move();

          expect(scrollIntoView).toHaveBeenCalledOnce();
          flushFrames();
          expect(scrollIntoView).toHaveBeenCalledOnce();
        });

        it('stays at the bottom of the page when Save was pressed there, so the last section stays the active one', async () => {
          vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
          metrics.docHeight = 3000;
          await saveFromSettings(2100, '06 Data');

          await waitFor(() =>
            expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith({
              top: 3000,
              behavior: 'instant',
            }),
          );
          expect(window.scrollBy).not.toHaveBeenCalled();
          await waitFor(() => expect(save()).toHaveFocus());
        });

        it('leaves the scroll and the focus alone when the saved layout is the one already active', async () => {
          const user = userEvent.setup();
          appService.initializeConfig.mockImplementation(() => undefined);
          yamlLoader.refreshMountedConfig.mockReturnValue(of({ status: 'valid', config: draft() }));
          await renderWith(layout);

          await user.click(save());

          await waitFor(() => expect(appService.initializeConfig).toHaveBeenCalledOnce());
          expect(window.scrollBy).not.toHaveBeenCalled();
          expect(save()).toHaveFocus();
          expect(rail()).not.toBeInTheDocument();
        });
      });

      it('keeps the 140 px floor of the spy while the rail is a column', async () => {
        resizeTo(1280);
        await renderWith(signal('vertical'));
        flushFrames();
        placeSections({ metadata: -500, settings: 150, categories: 520 });

        scrollTo(600);
        await waitFor(() => expect(currentItems()).toEqual(['01 Metadata']));

        placeSections({ metadata: -500, settings: 130, categories: 520 });
        scrollTo(620);
        await waitFor(() => expect(currentItems()).toEqual(['02 Settings']));
      });

      it('asks the chip bar for the stuck height: a section within 24 px below it is the active one', async () => {
        resizeTo(390);
        await renderWith(signal('vertical'));
        flushFrames();
        // The rail's directive keeps the scroll padding equal to the stuck part while it is stuck.
        document.documentElement.style.scrollPaddingTop = '300px';
        placeSections({ metadata: -500, settings: 320, categories: 520 });

        scrollTo(600);
        await waitFor(() => expect(currentItems()).toEqual(['02 Settings']));

        placeSections({ metadata: -500, settings: 330, categories: 520 });
        scrollTo(620);
        await waitFor(() => expect(currentItems()).toEqual(['01 Metadata']));
      });
    });
  });

  describe('validation summary', () => {
    const renderPage = () => render(ConfiguratorPageComponent, { providers: defaultProviders() });

    it('lists the errors in an alert panel above the first section, with the field path in front of each', async () => {
      validationErrors.set([
        { path: ['applications', '6', 'category'], message: "Category 'iot' does not exist." },
        { path: ['settings', 'itemsPerRow'], message: 'Items per row must be between 1 and 10.' },
      ]);
      await renderPage();

      const panel = screen.getByRole('alert');
      const first = document.getElementById('section-metadata') as HTMLElement;

      expect(
        within(panel).getByRole('heading', { name: 'Fix the following errors' }),
      ).toBeVisible();
      expect(
        within(panel)
          .getAllByRole('listitem')
          .map((item) => item.textContent?.trim()),
      ).toEqual([
        "applications[6].category — Category 'iot' does not exist.",
        'settings.itemsPerRow — Items per row must be between 1 and 10.',
      ]);
      expect(panel.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('shows an error without a field path as its message alone', async () => {
      validationErrors.set([{ path: [], message: 'Invalid YAML.' }]);
      await renderPage();

      const [item] = within(screen.getByRole('alert')).getAllByRole('listitem');

      expect(item.textContent?.trim()).toBe('Invalid YAML.');
    });

    it('shows no panel without errors', async () => {
      validationErrors.set([]);
      await renderPage();

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('switches and segmented controls', () => {
    beforeEach(() => {
      draft.set({
        ...draft(),
        settings: { ...draft().settings, showSeconds: false, searchEngines: [] },
      });
    });

    it('presents every display option and search engine as a named switch reflecting the draft', async () => {
      draft.set({
        ...draft(),
        settings: { ...draft().settings, showSeconds: true, searchEngines: ['duckduckgo'] },
      });
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });

      const names = within(document.getElementById('section-settings') as HTMLElement)
        .getAllByRole('switch')
        .map((control) => control.textContent?.trim());

      expect(names).toEqual([
        'Show seconds',
        'Show date',
        'Allow bookmarks',
        'Show “Apps” category',
        'Show descriptions',
        'Show labels',
        'Google',
        'DuckDuckGo',
        'Startpage',
        'YouTube',
      ]);
      expect(screen.getByRole('switch', { name: 'Show seconds' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
      expect(screen.getByRole('switch', { name: 'DuckDuckGo' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
      expect(screen.getByRole('switch', { name: 'Google' })).toHaveAttribute(
        'aria-checked',
        'false',
      );
    });

    it('toggles Show seconds with the Space key and writes the same draft field as before', async () => {
      const user = userEvent.setup();
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });

      screen.getByRole('switch', { name: 'Show seconds' }).focus();
      await user.keyboard(' ');

      expect(store.updateSettings).toHaveBeenCalledExactlyOnceWith({ showSeconds: true });
    });

    it('adds and removes a search engine through its switch', async () => {
      const user = userEvent.setup();
      draft.set({ ...draft(), settings: { ...draft().settings, searchEngines: ['google'] } });
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });

      await user.click(screen.getByRole('switch', { name: 'Startpage' }));
      expect(store.updateSettings).toHaveBeenLastCalledWith({
        searchEngines: ['google', 'startpage'],
      });

      await user.click(screen.getByRole('switch', { name: 'Google' }));
      expect(store.updateSettings).toHaveBeenLastCalledWith({ searchEngines: [] });
    });

    it('chooses the date position from a Top | Bottom group', async () => {
      const user = userEvent.setup();
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });
      const group = screen.getByRole('radiogroup', { name: 'Date position' });

      expect(
        within(group)
          .getAllByRole('radio')
          .map((r) => r.textContent?.trim()),
      ).toEqual(['Top', 'Bottom']);
      const current = draft().settings.datePosition;
      await user.click(
        within(group).getByRole('radio', { name: current === 'top' ? 'Bottom' : 'Top' }),
      );

      expect(store.updateSettings).toHaveBeenLastCalledWith({
        datePosition: current === 'top' ? 'bottom' : 'top',
      });
    });

    it('exports showSeconds: true after the switch is turned on (data parity)', async () => {
      const user = userEvent.setup();
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
      await render(ConfiguratorPageComponent, {
        providers: [
          { provide: AppService, useValue: appService },
          { provide: ThemeService, useValue: themeServiceStub() },
          {
            provide: MetadataService,
            useValue: { metadata: signal(DEFAULT_DASHBOARD_CONFIG.metadata) },
          },
          {
            provide: YamlLoaderService,
            useValue: {
              mountedPath: '/config/dashboard.yaml',
              mountedConfigResult: signal<MountedConfigResult>({
                status: 'valid',
                config: {
                  ...draft(),
                  settings: { ...draft().settings, showSeconds: false },
                },
              }),
              refreshMountedConfig: yamlLoader.refreshMountedConfig,
              rereadMountedConfig: yamlLoader.rereadMountedConfig,
            },
          },
          { provide: LoggerService, useValue: logger },
          { provide: NotificationService, useValue: notifications },
          { provide: ConfigWriteService, useValue: configWrite },
          ConfiguratorStore,
          ConfigExportService,
        ],
      });

      expect(screen.getByRole('switch', { name: 'Show seconds' })).toHaveAttribute(
        'aria-checked',
        'false',
      );
      await user.click(screen.getByRole('switch', { name: 'Show seconds' }));
      expect(screen.getByRole('switch', { name: 'Show seconds' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
      await user.click(screen.getByRole('button', { name: 'Copy YAML' }));

      await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
      expect(writeText.mock.calls[0][0]).toContain('showSeconds: true');
    });
  });

  describe('layout control', () => {
    afterEach(() => {
      store.updateSettings.mockReset();
      draft.set({ ...draft(), settings: { ...draft().settings, layout: 'horizontal' } });
    });

    /** The panel starts closed, so tests of the cards open it first. */
    const openLayoutPanel = (user: UserEvent) =>
      user.click(screen.getByRole('button', { name: /2 layouts/ }));

    it.each([
      ['horizontal', false],
      ['vertical', true],
    ] as const)(
      'says Items per row is used by the horizontal layout only and disables it only for vertical (%s)',
      async (layout, disabled) => {
        draft.set({ ...draft(), settings: { ...draft().settings, layout } });
        await render(ConfiguratorPageComponent, { providers: defaultProviders() });

        const field = screen.getByLabelText('Items per row');

        expect(screen.getByText('Used by the horizontal layout only.')).toBeVisible();
        expect(field).toHaveAccessibleDescription('Used by the horizontal layout only.');
        expect(field).toHaveValue(draft().settings.itemsPerRow);
        if (disabled) expect(field).toBeDisabled();
        else expect(field).toBeEnabled();
      },
    );

    it('enables Items per row again, with the same value, when Horizontal bar is chosen', async () => {
      const user = userEvent.setup();
      draft.set({ ...draft(), settings: { ...draft().settings, layout: 'vertical' } });
      store.updateSettings.mockImplementation((patch: Partial<DashboardSettings>) =>
        draft.set({ ...draft(), settings: { ...draft().settings, ...patch } }),
      );
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });
      const field = screen.getByLabelText('Items per row');
      const value = draft().settings.itemsPerRow;
      expect(field).toBeDisabled();

      await openLayoutPanel(user);
      await user.click(screen.getByRole('radio', { name: 'Horizontal bar' }));

      expect(field).toBeEnabled();
      expect(field).toHaveValue(value);
      await user.click(screen.getByRole('radio', { name: 'Vertical bar' }));
      expect(field).toBeDisabled();
      expect(draft().settings.itemsPerRow).toBe(value);
    });

    it('opens the Settings section, with the Default theme directly after the layout, reflecting the draft layout', async () => {
      const user = userEvent.setup();
      draft.set({ ...draft(), settings: { ...draft().settings, layout: 'vertical' } });
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });
      await openLayoutPanel(user);
      await user.click(screen.getByRole('button', { name: /\d+ themes/ }));

      const settings = within(document.getElementById('section-settings') as HTMLElement);
      const layout = settings.getByRole('group', { name: 'Layout' });

      expect(within(layout).getByRole('radio', { name: 'Vertical bar' })).toBeChecked();
      expect(
        layout.compareDocumentPosition(settings.getByRole('group', { name: 'Default theme' })),
      ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(settings.queryByRole('radiogroup', { name: 'Theme' })).toBeNull();
    });

    it('writes only the layout of the draft when a layout is chosen', async () => {
      const user = userEvent.setup();
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });

      await openLayoutPanel(user);
      await user.click(screen.getByRole('radio', { name: 'Vertical bar' }));

      expect(store.updateSettings).toHaveBeenCalledExactlyOnceWith({ layout: 'vertical' });
    });

    it('exports layout: vertical after Vertical bar is chosen (data parity)', async () => {
      const user = userEvent.setup();
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
      await render(ConfiguratorPageComponent, {
        providers: [
          { provide: AppService, useValue: appService },
          { provide: ThemeService, useValue: themeServiceStub() },
          {
            provide: MetadataService,
            useValue: { metadata: signal(DEFAULT_DASHBOARD_CONFIG.metadata) },
          },
          {
            provide: YamlLoaderService,
            useValue: {
              mountedPath: '/config/dashboard.yaml',
              mountedConfigResult: signal<MountedConfigResult>({
                status: 'valid',
                config: {
                  ...draft(),
                  settings: { ...draft().settings, layout: 'horizontal' },
                },
              }),
              refreshMountedConfig: yamlLoader.refreshMountedConfig,
              rereadMountedConfig: yamlLoader.rereadMountedConfig,
            },
          },
          { provide: LoggerService, useValue: logger },
          { provide: NotificationService, useValue: notifications },
          { provide: ConfigWriteService, useValue: configWrite },
          ConfiguratorStore,
          ConfigExportService,
        ],
      });

      await openLayoutPanel(user);
      expect(screen.getByRole('radio', { name: 'Horizontal bar' })).toBeChecked();
      await user.click(screen.getByRole('radio', { name: 'Vertical bar' }));
      expect(screen.getByRole('radio', { name: 'Vertical bar' })).toBeChecked();
      await user.click(screen.getByRole('button', { name: 'Copy YAML' }));

      await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
      expect(writeText.mock.calls[0][0]).toContain('layout: vertical');
    });
  });

  describe('default theme control', () => {
    afterEach(() => {
      store.updateSettings.mockReset();
      draft.set({ ...draft(), settings: { ...draft().settings, theme: 'dark' } });
    });

    /** The panel starts closed, so tests of the cards open it first. */
    const openThemePanel = (user: UserEvent) =>
      user.click(screen.getByRole('button', { name: /\d+ themes/ }));

    /** Renders the page on the real store, with a mounted YAML whose `settings.theme` is `theme`. */
    const renderWithMountedTheme = async (theme: DashboardConfig['settings']['theme']) => {
      const user = userEvent.setup();
      const writeText = vi.fn().mockResolvedValue(undefined);
      const themeService = themeServiceStub();
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
      await render(ConfiguratorPageComponent, {
        providers: [
          { provide: AppService, useValue: appService },
          { provide: ThemeService, useValue: themeService },
          {
            provide: MetadataService,
            useValue: { metadata: signal(DEFAULT_DASHBOARD_CONFIG.metadata) },
          },
          {
            provide: YamlLoaderService,
            useValue: {
              mountedPath: '/config/dashboard.yaml',
              mountedConfigResult: signal<MountedConfigResult>({
                status: 'valid',
                config: { ...draft(), settings: { ...draft().settings, theme } },
              }),
              refreshMountedConfig: yamlLoader.refreshMountedConfig,
              rereadMountedConfig: yamlLoader.rereadMountedConfig,
            },
          },
          { provide: LoggerService, useValue: logger },
          { provide: NotificationService, useValue: notifications },
          { provide: ConfigWriteService, useValue: configWrite },
          ConfiguratorStore,
          ConfigExportService,
        ],
      });
      return { user, writeText, themeService };
    };

    it('offers Auto, Dark, Light and Catppuccin Mocha, and reads 4 themes', async () => {
      const user = userEvent.setup();
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });

      expect(screen.getByRole('button', { name: /4 themes/ })).toBeInTheDocument();
      await openThemePanel(user);
      const group = screen.getByRole('group', { name: 'Default theme' });

      expect(
        within(group)
          .getAllByRole('radio')
          .map((radio) => radio.getAttribute('aria-labelledby'))
          .map((id) => document.getElementById(id ?? '')?.textContent?.trim()),
      ).toEqual(['Auto', 'Dark', 'Light', 'Catppuccin Mocha']);

      await user.click(within(group).getByRole('radio', { name: 'Catppuccin Mocha' }));
      expect(store.updateSettings).toHaveBeenLastCalledWith({ theme: 'catppuccin-mocha' });
    });

    it('replaces the Theme segmented control with the Default theme disclosure, closed, below the layout', async () => {
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });

      const settings = within(document.getElementById('section-settings') as HTMLElement);
      const layout = settings.getByRole('button', { name: /\d+ layouts/ });
      const theme = settings.getByRole('button', { name: /\d+ themes/ });

      expect(theme).toHaveAttribute('aria-expanded', 'false');
      expect(settings.getByText('Default theme')).toBeInTheDocument();
      expect(layout.compareDocumentPosition(theme)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(settings.queryByRole('radiogroup', { name: 'Theme' })).toBeNull();
    });

    it('writes only the theme of the draft when a theme is chosen', async () => {
      const user = userEvent.setup();
      await render(ConfiguratorPageComponent, { providers: defaultProviders() });

      await openThemePanel(user);
      await user.click(screen.getByRole('radio', { name: 'Light' }));

      expect(store.updateSettings).toHaveBeenCalledExactlyOnceWith({ theme: 'light' });
    });

    it('selects Auto for a draft imported from theme: auto and exports theme: auto', async () => {
      const { user, writeText } = await renderWithMountedTheme('auto');

      await openThemePanel(user);
      expect(screen.getByRole('radio', { name: 'Auto' })).toBeChecked();
      await user.click(screen.getByRole('button', { name: 'Copy YAML' }));

      await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
      expect(writeText.mock.calls[0][0]).toContain('theme: auto');
    });

    it('exports the chosen theme and leaves the device preference alone', async () => {
      const { user, writeText, themeService } = await renderWithMountedTheme('auto');

      await openThemePanel(user);
      await user.click(screen.getByRole('radio', { name: 'Light' }));
      await user.click(screen.getByRole('button', { name: 'Copy YAML' }));

      await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
      expect(writeText.mock.calls[0][0]).toContain('settings:\n  theme: light\n');
      expect(themeService.select).not.toHaveBeenCalled();
    });
  });

  describe('saving a changed default theme', () => {
    const root = document.documentElement;
    const key = 'dashboard-theme';
    const writeText = vi.fn().mockResolvedValue(undefined);

    afterEach(() => {
      localStorage.clear();
      root.removeAttribute('data-theme');
    });

    /**
     * Renders the page on the real ThemeService over `localStorage`, with a live configuration whose
     * `settings.theme` is `live` (a successful save refreshes it to what was saved, as the app does)
     * and a draft that will be saved with `settings.theme: saved`.
     */
    const setup = async ({
      stored,
      live,
      saved,
      result = { status: 'saved' },
      settings = {},
    }: {
      stored: string | null;
      live: ThemeSetting;
      saved: ThemeSetting;
      result?: ConfigWriteResult;
      settings?: Partial<DashboardSettings>;
    }) => {
      if (stored !== null) localStorage.setItem(key, stored);
      const liveSettings = signal<DashboardSettings>({
        ...DEFAULT_DASHBOARD_CONFIG.settings,
        theme: live,
      });
      const config = {
        ...draft(),
        settings: { ...draft().settings, theme: saved, ...settings },
      };
      store.validate.mockReturnValue(true);
      store.toDashboardConfig.mockReturnValue(config);
      configWrite.hasToken.mockReturnValue(true);
      configWrite.save.mockReturnValue(of(result));
      yamlLoader.refreshMountedConfig.mockReturnValue(of({ status: 'valid', config }));
      appService.initializeConfig.mockImplementation((fresh: DashboardConfig) =>
        liveSettings.set(fresh.settings),
      );
      const user = userEvent.setup();
      // userEvent installs its own clipboard: ours goes in after it.
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

      const view = await render(ConfiguratorPageComponent, {
        providers: [
          ...defaultProviders().filter(({ provide }) => provide !== ThemeService),
          ...exportProviders(),
          ThemeService,
          {
            provide: SettingsService,
            useValue: {
              settings: liveSettings,
              layout: computed(() => liveSettings().layout),
            },
          },
        ],
      });
      TestBed.flushEffects();
      const themeService = TestBed.inject(ThemeService);
      const clearPreference = vi.spyOn(themeService, 'clearPreference');

      return { user, view, themeService, clearPreference };
    };
    const settle = async (view: { fixture: { whenStable: () => Promise<unknown> } }) => {
      await waitFor(() => expect(configWrite.save).toHaveBeenCalledOnce());
      await view.fixture.whenStable();
      TestBed.flushEffects();
    };

    it.each([
      ['a device pinned to dark when the default becomes light', 'dark', 'dark', 'light'],
      ['a device pinned to light when the default becomes dark', 'light', 'light', 'dark'],
      [
        'a device pinned to light when the default becomes dark from another one',
        'light',
        'dark',
        'light',
      ],
    ] as const)('applies the saved default on %s', async (_label, stored, live, saved) => {
      const { user, view, themeService } = await setup({ stored, live, saved });
      expect(themeService.theme()).toBe(stored);

      await user.click(screen.getByRole('button', { name: 'Save' }));
      await settle(view);

      expect(localStorage.getItem(key)).toBeNull();
      expect(root).toHaveAttribute('data-theme', saved);
      expect(themeService.theme()).toBe(saved);
    });

    it('lets a saved auto follow the system on this device, which does not prefer light here', async () => {
      const { user, view, themeService } = await setup({
        stored: 'light',
        live: 'dark',
        saved: 'auto',
      });

      await user.click(screen.getByRole('button', { name: 'Save' }));
      await settle(view);

      expect(localStorage.getItem(key)).toBeNull();
      expect(themeService.preference()).toBe('auto');
      expect(root).toHaveAttribute('data-theme', 'dark');
    });

    it('keeps the device theme when only another setting is saved', async () => {
      const { user, view, clearPreference } = await setup({
        stored: 'light',
        live: 'dark',
        saved: 'dark',
        settings: { itemsPerRow: 6 },
      });

      await user.click(screen.getByRole('button', { name: 'Save' }));
      await settle(view);

      expect(clearPreference).not.toHaveBeenCalled();
      expect(localStorage.getItem(key)).toBe('light');
      expect(root).toHaveAttribute('data-theme', 'light');
    });

    it.each([
      ['rejected by the server', { status: 'invalid', errors: [] }],
      [
        'refused for its token',
        { status: 'unauthorized', message: 'The write token was rejected.' },
      ],
      [
        'unable to reach the server',
        { status: 'error', message: 'Unable to reach the write endpoint.' },
      ],
    ] as const)('keeps the device theme when the save is %s', async (_label, result) => {
      const { user, view, clearPreference } = await setup({
        stored: 'dark',
        live: 'dark',
        saved: 'light',
        result,
      });

      await user.click(screen.getByRole('button', { name: 'Save' }));
      await settle(view);

      expect(clearPreference).not.toHaveBeenCalled();
      expect(localStorage.getItem(key)).toBe('dark');
      expect(root).toHaveAttribute('data-theme', 'dark');
    });

    it('keeps the device theme when the changed default is only copied or downloaded', async () => {
      const createObjectURL = vi.fn(() => 'blob:dashboard');
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
      Object.defineProperty(globalThis, 'URL', {
        configurable: true,
        value: stubUrlStatics(createObjectURL, vi.fn()),
      });
      const { user, clearPreference } = await setup({
        stored: 'dark',
        live: 'dark',
        saved: 'light',
      });

      await user.click(screen.getByRole('button', { name: 'Copy YAML' }));
      await user.click(screen.getByRole('button', { name: 'Download YAML' }));

      expect(writeText).toHaveBeenCalled();
      expect(createObjectURL).toHaveBeenCalled();
      expect(configWrite.save).not.toHaveBeenCalled();
      expect(clearPreference).not.toHaveBeenCalled();
      expect(localStorage.getItem(key)).toBe('dark');
    });

    it('forgets the device choice before the live configuration is refreshed', async () => {
      const { user, view, clearPreference } = await setup({
        stored: 'dark',
        live: 'dark',
        saved: 'light',
      });

      await user.click(screen.getByRole('button', { name: 'Save' }));
      await settle(view);

      expect(clearPreference).toHaveBeenCalledOnce();
      expect(clearPreference.mock.invocationCallOrder[0]).toBeLessThan(
        appService.initializeConfig.mock.invocationCallOrder[0],
      );
    });
  });

  describe('when the server configuration changed since it was loaded', () => {
    const titled = (title: string, version: string): MountedConfigResult => ({
      status: 'valid',
      config: { ...draft(), metadata: { ...draft().metadata, title } },
      version,
    });
    const mounted = signal<MountedConfigResult>(titled('Loaded', 'v1'));
    const serverNowHas = (result: MountedConfigResult) =>
      yamlLoader.rereadMountedConfig.mockImplementation(() => {
        mounted.set(result);
        return of(result);
      });

    const setup = async (storeProvider: Provider = ConfiguratorStore) => {
      configWrite.hasToken.mockReturnValue(true);
      const view = await render(ConfiguratorPageComponent, {
        providers: [
          ...defaultProviders().filter(
            ({ provide }) => provide !== ConfiguratorStore && provide !== YamlLoaderService,
          ),
          {
            provide: YamlLoaderService,
            useValue: {
              mountedPath: '/config/dashboard.yaml',
              mountedConfigResult: mounted,
              refreshMountedConfig: yamlLoader.refreshMountedConfig,
              rereadMountedConfig: yamlLoader.rereadMountedConfig,
            },
          },
          ...exportProviders(),
          storeProvider,
        ],
      });
      return { view, user: userEvent.setup() };
    };
    const title = () => screen.getByRole('textbox', { name: 'Dashboard title' });
    const edit = async (user: UserEvent, value: string) => {
      await user.clear(title());
      await user.type(title(), value);
    };
    const save = (user: UserEvent) => user.click(screen.getByRole('button', { name: 'Save' }));

    beforeEach(() => {
      mounted.set(titled('Loaded', 'v1'));
      yamlCodec.serialize.mockReturnValue('');
    });

    it('starts from what the server has when it is entered', async () => {
      serverNowHas(titled('Newer', 'v2'));

      await setup();

      await waitFor(() => expect(title()).toHaveValue('Newer'));
    });

    it('keeps a draft with unsaved changes when the page is entered again', async () => {
      serverNowHas(titled('Newer', 'v2'));
      const dirtyStore = () => {
        const store = new ConfiguratorStore();
        store.updateMetadata({ title: 'Mine' });
        return store;
      };
      // The route keeps its store while the user is on the dashboard: entering again finds it edited.
      await setup({ provide: ConfiguratorStore, useFactory: dirtyStore });

      expect(title()).toHaveValue('Mine');
    });

    it('keeps edits made before the file was read again', async () => {
      const reread = new Subject<MountedConfigResult>();
      yamlLoader.rereadMountedConfig.mockReturnValue(reread);
      const { view, user } = await setup();
      await edit(user, 'Mine');

      mounted.set(titled('Newer', 'v2'));
      reread.next(titled('Newer', 'v2'));
      reread.complete();
      await view.fixture.whenStable();

      expect(title()).toHaveValue('Mine');
    });

    it('saves nothing and offers both ways out, then overwrites from the server version', async () => {
      const { view, user } = await setup();
      await edit(user, 'Mine');
      serverNowHas(titled('Theirs', 'v2'));
      configWrite.save.mockReturnValueOnce(of({ status: 'conflict', version: 'v2' }));

      await save(user);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Not saved');
      expect(alert).toHaveTextContent('kept as a backup');
      expect(title()).toHaveValue('Mine');
      await expectNoAxeViolations(view.container);
      configWrite.save.mockReturnValueOnce(of({ status: 'saved', version: 'v3' }));

      await user.click(screen.getByRole('button', { name: 'Overwrite' }));

      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
      expect(configWrite.save.mock.lastCall?.[1]).toBe('v2');
      await edit(user, 'Mine again');
      configWrite.save.mockReturnValueOnce(of({ status: 'saved', version: 'v4' }));
      await save(user);
      expect(configWrite.save.mock.lastCall?.[1]).toBe('v3');
    });

    it('drops the edits for the server version when asked to', async () => {
      const { user } = await setup();
      await edit(user, 'Mine');
      serverNowHas(titled('Theirs', 'v2'));
      configWrite.save.mockReturnValueOnce(of({ status: 'conflict', version: 'v2' }));
      await save(user);

      await user.click(await screen.findByRole('button', { name: 'Load the server version' }));

      await waitFor(() => expect(title()).toHaveValue('Theirs'));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('keeps the draft when the server version cannot be loaded', async () => {
      const { user } = await setup();
      await edit(user, 'Mine');
      configWrite.save.mockReturnValueOnce(of({ status: 'conflict', version: 'v2' }));
      await save(user);

      await user.click(await screen.findByRole('button', { name: 'Load the server version' }));

      expect(title()).toHaveValue('Mine');
      expect(notifications.error).toHaveBeenLastCalledWith(
        'The configuration on the server could not be loaded. Your draft is unchanged.',
      );
    });
  });

  describe('theme and accessibility matrix', () => {
    const root = document.documentElement;
    const originalWidth = window.innerWidth;
    const resizeTo = (width: number) =>
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });

    let restoreScrollIntoView: () => void;

    beforeEach(() => {
      ({ restore: restoreScrollIntoView } = stubScrollIntoView());
    });

    afterEach(() => {
      restoreScrollIntoView();
      root.removeAttribute('data-theme');
      localStorage.clear();
      resizeTo(originalWidth);
    });

    it('applies a theme from the picker in the header and stores the choice as the dashboard does', async () => {
      const user = userEvent.setup();
      localStorage.setItem('dashboard-theme', 'dark');
      await render(ConfiguratorPageComponent, {
        providers: [
          ...defaultProviders().filter(({ provide }) => provide !== ThemeService),
          ThemeService,
          {
            provide: SettingsService,
            useValue: {
              settings: signal(DEFAULT_DASHBOARD_CONFIG.settings),
              layout: signal(DEFAULT_DASHBOARD_CONFIG.settings.layout),
            },
          },
          { provide: LoggerService, useValue: logger },
          { provide: NotificationService, useValue: notifications },
        ],
      });
      expect(root).toHaveAttribute('data-theme', 'dark');

      await user.click(screen.getByRole('button', { name: 'Change theme, current: Dark' }));
      await user.click(screen.getByRole('option', { name: /^Catppuccin Mocha/ }));

      expect(root).toHaveAttribute('data-theme', 'catppuccin-mocha');
      expect(localStorage.getItem('dashboard-theme')).toBe('catppuccin-mocha');
      expect(
        screen.getByRole('button', { name: 'Change theme, current: Catppuccin Mocha' }),
      ).toBeInTheDocument();

      // The dashboard reads the same stored preference when it is displayed.
      root.removeAttribute('data-theme');
      const dashboardTheme = TestBed.runInInjectionContext(() => new ThemeService());
      TestBed.flushEffects();
      expect(dashboardTheme.theme()).toBe('catppuccin-mocha');
      expect(root).toHaveAttribute('data-theme', 'catppuccin-mocha');
    });

    it.each(
      THEME_IDS.flatMap((theme) =>
        ([1440, 390] as const).flatMap((width) =>
          (['valid', 'invalid'] as const).map((state) => [theme, width, state] as const),
        ),
      ),
    )(
      'has no detectable AXE violations in the %s theme at %i px with a %s draft and an open editor',
      async (theme, width, state) => {
        const user = userEvent.setup();
        root.dataset['theme'] = theme;
        resizeTo(width);
        if (state === 'valid') validationErrors.set([]);
        const view = await render(ConfiguratorPageComponent, { providers: defaultProviders() });

        // An invalid row opens by itself; a valid one needs Edit.
        const edit = screen.getByRole('button', { name: 'Edit Plex' });
        if (edit.getAttribute('aria-expanded') === 'false') await user.click(edit);
        expect(screen.getByLabelText('Application ID for Plex')).toBeVisible();

        await expectNoAxeViolations(view.container);
      },
    );
  });
});
