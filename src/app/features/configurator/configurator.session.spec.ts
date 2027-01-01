import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';

import { DashboardConfig, DEFAULT_DASHBOARD_CONFIG } from '../../core/models/dashboard.models';
import { AppService } from '../../core/services/app.service';
import { ConfigWriteService, ConfigWriteResult } from '../../core/services/config-write.service';
import { DemoService } from '../../core/services/demo.service';
import { NotificationService } from '../../core/services/notification.service';
import { SettingsService } from '../../core/services/settings.service';
import { ThemeService } from '../../core/services/theme.service';
import { YamlCodecService } from '../../core/services/yaml-codec.service';
import { MountedConfigResult, YamlLoaderService } from '../../core/services/yaml-loader.service';

import { ConfiguratorSession } from './configurator.session';
import { ConfiguratorStore } from './configurator.store';

const config: DashboardConfig = {
  ...DEFAULT_DASHBOARD_CONFIG,
  categories: [{ id: 'media', name: 'Media' }],
  applications: [
    {
      id: 'plex',
      name: 'Plex',
      description: '',
      url: 'https://plex.example.test',
      icon: { type: 'name', value: 'plex' },
      category: 'media',
      openNewTab: true,
      tags: [],
      favorite: false,
      healthCheck: false,
    },
  ],
};
const loaded = (title: string, version: string): MountedConfigResult => ({
  status: 'valid',
  config: { ...config, metadata: { ...config.metadata, title } },
  version,
});

describe('ConfiguratorSession', () => {
  const isDemo = signal(false);
  const mounted = signal<MountedConfigResult>(loaded('Loaded', 'v1'));
  const yamlLoader = {
    mountedConfigResult: mounted,
    refreshMountedConfig: vi.fn(),
    rereadMountedConfig: vi.fn(),
  };
  const configWrite = {
    hasToken: vi.fn(),
    setToken: vi.fn(),
    save: vi.fn(),
    getCapabilities: vi.fn(),
  };
  const appService = { initializeConfig: vi.fn() };
  const themeService = { clearPreference: vi.fn() };
  const notifications = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
  const beforeInstall = vi.fn();

  let store: ConfiguratorStore;
  let session: ConfiguratorSession;

  const serverAnswers = (result: ConfigWriteResult) =>
    configWrite.save.mockReturnValueOnce(of(result));
  const serverFileIs = (result: MountedConfigResult) =>
    yamlLoader.rereadMountedConfig.mockImplementation(() => {
      mounted.set(result);
      return of(result);
    });
  const edit = (title: string) => store.updateMetadata({ title });
  const title = () => store.draft().metadata.title;

  beforeEach(() => {
    vi.resetAllMocks();
    isDemo.set(false);
    mounted.set(loaded('Loaded', 'v1'));
    configWrite.hasToken.mockReturnValue(true);
    configWrite.getCapabilities.mockReturnValue(
      of({ reachable: true, write: true, hasBackups: false }),
    );
    yamlLoader.refreshMountedConfig.mockReturnValue(of(loaded('Fresh', 'v2')));
    yamlLoader.rereadMountedConfig.mockReturnValue(of({ status: 'unavailable', message: 'n/a' }));

    TestBed.configureTestingModule({
      providers: [
        ConfiguratorStore,
        ConfiguratorSession,
        { provide: AppService, useValue: appService },
        { provide: ConfigWriteService, useValue: configWrite },
        { provide: DemoService, useValue: { isDemo } },
        { provide: SettingsService, useValue: { settings: signal(config.settings) } },
        { provide: ThemeService, useValue: themeService },
        { provide: NotificationService, useValue: notifications },
        { provide: YamlCodecService, useValue: {} },
        { provide: YamlLoaderService, useValue: yamlLoader },
      ],
    });
    store = TestBed.inject(ConfiguratorStore);
    session = TestBed.inject(ConfiguratorSession);
    session.enter(beforeInstall);
  });

  describe('on entering', () => {
    it('asks what the server can do, and disables writing only when it says so', async () => {
      expect(session.writeEnabled()).toBe(true);
      configWrite.getCapabilities.mockReturnValue(
        of({ reachable: true, write: false, hasBackups: false }),
      );

      await session.refreshCapabilities();

      expect(session.writeEnabled()).toBe(false);
      expect(session.capabilities()?.hasBackups).toBe(false);
    });

    it('starts from the file on the server, unless the draft has unsaved changes', async () => {
      serverFileIs(loaded('Newer', 'v2'));
      session.enter(beforeInstall);
      await Promise.resolve();
      expect(title()).toBe('Newer');

      edit('Mine');
      serverFileIs(loaded('Newest', 'v3'));
      session.enter(beforeInstall);
      await Promise.resolve();

      expect(title()).toBe('Mine');
    });

    it('keeps a draft that was replaced while the file was being read', async () => {
      const answer = new Subject<MountedConfigResult>();
      mounted.set({ status: 'missing' });
      yamlLoader.rereadMountedConfig.mockReturnValue(answer);
      session.enter(beforeInstall);
      // With nothing saved there is nothing to lose, so the draft stays clean.
      store.startEmpty();

      mounted.set(loaded('Newer', 'v2'));
      answer.next(loaded('Newer', 'v2'));
      answer.complete();
      await Promise.resolve();

      expect(title()).not.toBe('Newer');
    });

    it('forgets a token prompt left open', async () => {
      configWrite.hasToken.mockReturnValue(false);
      edit('Mine');
      await session.save();
      expect(session.tokenNeeded()).toBe(true);

      session.enter(beforeInstall);

      expect(session.tokenNeeded()).toBe(false);
    });
  });

  describe('the write token', () => {
    beforeEach(() => {
      configWrite.hasToken.mockReturnValue(false);
      edit('Mine');
    });

    it('is asked for before anything is sent, and the save goes on once given', async () => {
      await session.save();
      expect(session.tokenNeeded()).toBe(true);
      expect(configWrite.save).not.toHaveBeenCalled();
      serverAnswers({ status: 'saved', version: 'v2' });

      await session.confirmToken('secret');

      expect(configWrite.setToken).toHaveBeenCalledWith('secret');
      expect(session.tokenNeeded()).toBe(false);
      expect(configWrite.save.mock.lastCall?.[1]).toBe('v1');
    });

    it.each(['cancelToken', 'discard'] as const)('is no longer asked for after %s', async (way) => {
      await session.save();

      session[way]();

      expect(session.tokenNeeded()).toBe(false);
      expect(title()).toBe(way === 'discard' ? 'Loaded' : 'Mine');
    });

    it('is asked for again when the server rejects it', async () => {
      configWrite.hasToken.mockReturnValue(true);
      serverAnswers({ status: 'unauthorized', message: 'The write token was rejected.' });

      await session.save();

      expect(session.tokenNeeded()).toBe(true);
      expect(notifications.error).toHaveBeenCalledWith('The write token was rejected.');
    });
  });

  it('sends nothing, and asks for no token, while the draft is invalid', async () => {
    configWrite.hasToken.mockReturnValue(false);
    store.startEmpty();

    await expect(session.save()).resolves.toBe(true);

    expect(store.validationErrors().length).toBeGreaterThan(0);
    expect(session.tokenNeeded()).toBe(false);
    expect(configWrite.save).not.toHaveBeenCalled();
  });

  describe('a successful save', () => {
    beforeEach(() => edit('Mine'));

    it('leaves the draft saved and installs what the server now has, after warning the page', async () => {
      serverAnswers({ status: 'saved', version: 'v2' });

      await session.save();

      expect(store.isDirty()).toBe(false);
      expect(store.baseVersion).toBe('v2');
      const fresh = loaded('Fresh', 'v2');
      const installed = fresh.status === 'valid' ? fresh.config : undefined;
      expect(beforeInstall).toHaveBeenCalledWith(installed);
      expect(appService.initializeConfig).toHaveBeenCalledWith(installed);
      expect(beforeInstall.mock.invocationCallOrder[0]).toBeLessThan(
        appService.initializeConfig.mock.invocationCallOrder[0],
      );
      expect(configWrite.getCapabilities).toHaveBeenCalledTimes(2);
    });

    it('installs nothing when the file cannot be read back', async () => {
      serverAnswers({ status: 'saved', version: 'v2' });
      yamlLoader.refreshMountedConfig.mockReturnValue(of({ status: 'missing' }));

      await session.save();

      expect(appService.initializeConfig).not.toHaveBeenCalled();
    });

    it.each([
      [false, 5, 'Configuration saved. The previous version is now the latest backup.'],
      [false, 0, 'Configuration saved to the server.'],
      [true, 0, 'Configuration saved in this browser.'],
    ])('says what happened (demo %s, %i backups)', async (demo, backups, message) => {
      isDemo.set(demo);
      store.updateSettings({ backups });
      expect(session.makesBackup()).toBe(backups > 0);
      serverAnswers({ status: 'saved' });

      await session.save();

      expect(notifications.success).toHaveBeenCalledWith(message);
    });

    it.each([
      ['light', 1],
      [config.settings.theme, 0],
    ] as const)('drops the device theme only for a new default (%s)', async (theme, times) => {
      store.updateSettings({ theme });
      serverAnswers({ status: 'saved' });

      await session.save();

      expect(themeService.clearPreference).toHaveBeenCalledTimes(times);
    });

    it('keeps edits made while it was in flight, against the new version', async () => {
      const answer = new Subject<ConfigWriteResult>();
      configWrite.save.mockReturnValueOnce(answer);
      const saving = session.save();
      expect(session.saving()).toBe(true);

      edit('Later');
      answer.next({ status: 'saved', version: 'v2' });
      answer.complete();
      await saving;

      expect(session.saving()).toBe(false);
      expect(store.isDirty()).toBe(true);
      expect(store.baseVersion).toBe('v2');
    });
  });

  describe('a refused save', () => {
    beforeEach(() => edit('Mine'));

    it('lists what the server rejected', async () => {
      const errors = [{ path: ['metadata', 'title'], message: 'Too long.' }];
      serverAnswers({ status: 'invalid', errors });

      await expect(session.save()).resolves.toBe(true);

      expect(store.validationErrors()).toEqual(errors);
      expect(notifications.error).toHaveBeenCalledWith(
        'The server rejected the configuration. Check the errors below.',
      );
    });

    it('reports any other failure and keeps the draft', async () => {
      serverAnswers({ status: 'error', message: 'Disk full.' });

      await expect(session.save()).resolves.toBe(false);

      expect(notifications.error).toHaveBeenCalledWith('Disk full.');
      expect(store.isDirty()).toBe(true);
    });

    it('records a conflict, reads the file again and overwrites from its version', async () => {
      serverFileIs(loaded('Theirs', 'v2'));
      serverAnswers({ status: 'conflict', version: 'v2' });

      await session.save();

      expect(store.conflict()).toEqual({ version: 'v2' });
      expect(store.savedConfig()?.metadata.title).toBe('Theirs');
      expect(title()).toBe('Mine');
      serverAnswers({ status: 'saved', version: 'v3' });

      await session.overwrite();

      expect(configWrite.save.mock.lastCall?.[1]).toBe('v2');
      expect(store.conflict()).toBeNull();
    });

    it('sends nothing on overwrite without a conflict', async () => {
      await session.overwrite();

      expect(configWrite.save).not.toHaveBeenCalled();
    });

    it('replaces the draft with the server version on request', async () => {
      serverFileIs(loaded('Theirs', 'v2'));

      await session.loadServerVersion();

      expect(title()).toBe('Theirs');
    });

    it('keeps the draft when the server version cannot be loaded', async () => {
      await session.loadServerVersion();

      expect(title()).toBe('Mine');
      expect(notifications.error).toHaveBeenCalledWith(
        'The configuration on the server could not be loaded. Your draft is unchanged.',
      );
    });
  });
});
