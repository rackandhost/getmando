import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, NEVER, of, throwError } from 'rxjs';

import { DashboardConfig, DEFAULT_DASHBOARD_CONFIG } from '../models/dashboard.models';

import { DemoService, RELOAD_PAGE } from './demo.service';
import { LoggerService } from './logger.service';
import { NotificationService } from './notification.service';
import { YamlCodecService } from './yaml-codec.service';

const STORAGE_KEY = 'dashboard-demo';

const MOUNTED: DashboardConfig = {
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

const titled = (title: string, backups = 5): DashboardConfig => ({
  ...MOUNTED,
  metadata: { ...MOUNTED.metadata, title },
  settings: { ...MOUNTED.settings, backups },
});

describe('DemoService', () => {
  const http = { get: vi.fn() };
  const notifications = { warning: vi.fn(), error: vi.fn() };
  const logger = { warn: vi.fn() };
  const reload = vi.fn();

  const create = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: http },
        { provide: NotificationService, useValue: notifications },
        { provide: LoggerService, useValue: logger },
        { provide: RELOAD_PAGE, useValue: reload },
      ],
    });
    return TestBed.inject(DemoService);
  };
  const titleOf = (yaml: string) => TestBed.inject(YamlCodecService).parse(yaml);
  const save = async (service: DemoService, config: DashboardConfig) =>
    (await firstValueFrom(service.save(config))).status;
  const list = async (service: DemoService) => {
    const result = await firstValueFrom(service.listBackups());
    return result.status === 'ok' ? result.value : [];
  };

  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('detection', () => {
    it('is on only when the sidecar says demo: true, asking once', async () => {
      http.get.mockReturnValue(of({ demo: true }));
      const service = create();

      await expect(firstValueFrom(service.detect())).resolves.toBe(true);
      await expect(firstValueFrom(service.detect())).resolves.toBe(true);

      expect(service.isDemo()).toBe(true);
      expect(http.get).toHaveBeenCalledExactlyOnceWith('/api/capabilities');
    });

    it.each([
      ['has no demo field', of({ write: true })],
      ['is not a boolean', of({ demo: 'true' })],
      ['is a page', of('<!doctype html>')],
      ['fails', throwError(() => new Error('offline'))],
    ])('is off when the answer %s', async (_case, answer) => {
      http.get.mockReturnValue(answer);
      const service = create();

      await expect(firstValueFrom(service.detect())).resolves.toBe(false);

      expect(service.isDemo()).toBe(false);
    });

    it('is off when there is no answer in 2 s', async () => {
      vi.useFakeTimers();
      http.get.mockReturnValue(NEVER);
      const service = create();
      const detected = firstValueFrom(service.detect());

      await vi.advanceTimersByTimeAsync(2000);

      await expect(detected).resolves.toBe(false);
    });
  });

  describe('saved configuration', () => {
    it('has none on a first visit', () => {
      expect(create().load(MOUNTED)).toBeUndefined();
    });

    it('is kept for the next visit', async () => {
      const service = create();
      service.load(MOUNTED);

      await expect(save(service, titled('Mine'))).resolves.toBe('saved');

      expect(create().load(MOUNTED)?.metadata.title).toBe('Mine');
    });

    it.each([
      ['not JSON', '{'],
      ['another shape', '{"config":1}'],
      ['a configuration the schema rejects', '{"config":"metadata: 1","backups":[]}'],
    ])('is removed, with a warning, when it is %s', (_case, stored) => {
      localStorage.setItem(STORAGE_KEY, stored);

      expect(create().load(MOUNTED)).toBeUndefined();

      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(notifications.warning).toHaveBeenCalledOnce();
    });

    it('reports a failed save and keeps what there was', async () => {
      const service = create();
      service.load(MOUNTED);
      await save(service, titled('First'));
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });

      await expect(firstValueFrom(service.save(titled('Second')))).resolves.toEqual({
        status: 'error',
        message: 'Your changes could not be saved in this browser.',
      });

      expect(service.load(MOUNTED)?.metadata.title).toBe('First');
    });

    it('reads as absent, without a warning, when storage is blocked', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });

      expect(create().load(MOUNTED)).toBeUndefined();
      expect(notifications.warning).not.toHaveBeenCalled();
    });
  });

  describe('backups', () => {
    const titles = async (service: DemoService) => {
      const titled = (await list(service)).map(async ({ id }) => {
        const result = await firstValueFrom(service.readBackup(id));
        const parsed = titleOf(result.status === 'ok' ? result.value : '');
        return parsed.success ? parsed.config.metadata.title : 'invalid';
      });
      return Promise.all(titled);
    };

    it('needs no token, and says whether there are backups', async () => {
      const service = create();
      service.load(MOUNTED);
      expect(service.hasToken()).toBe(true);
      await expect(firstValueFrom(service.getCapabilities())).resolves.toEqual({
        reachable: true,
        write: true,
        hasBackups: false,
      });

      await save(service, titled('One'));

      await expect(firstValueFrom(service.getCapabilities())).resolves.toMatchObject({
        hasBackups: true,
      });
      expect(http.get).not.toHaveBeenCalled();
    });

    it('keeps the mounted configuration on the first save, then the newest first', async () => {
      const service = create();
      service.load(MOUNTED);

      await save(service, titled('One'));
      await save(service, titled('Two'));

      await expect(titles(service)).resolves.toEqual(['One', MOUNTED.metadata.title]);
      expect((await list(service))[0].id).toMatch(/^dashboard-\d{8}-\d{6}-[0-9a-f]{6}\.yaml$/);
    });

    it('adds none when nothing changed', async () => {
      const service = create();
      service.load(MOUNTED);
      await save(service, titled('One'));

      await save(service, titled('One'));

      await expect(list(service)).resolves.toHaveLength(1);
    });

    it('drops the oldest beyond the retention', async () => {
      const service = create();
      service.load(MOUNTED);

      for (const title of ['One', 'Two', 'Three']) await save(service, titled(title, 2));

      await expect(titles(service)).resolves.toEqual(['Two', 'One']);
    });

    it('with a retention of 0 adds none and deletes none', async () => {
      const service = create();
      service.load(MOUNTED);
      await save(service, titled('One'));

      await save(service, titled('Two', 0));

      await expect(titles(service)).resolves.toEqual([MOUNTED.metadata.title]);
    });

    it('has nothing to keep when there was no configuration', async () => {
      const service = create();
      service.load(undefined);

      await save(service, titled('One'));

      await expect(list(service)).resolves.toEqual([]);
    });

    it('deletes one, and says when it is not there', async () => {
      const service = create();
      service.load(MOUNTED);
      await save(service, titled('One'));
      const [{ id }] = await list(service);
      const missing = { status: 'error', message: 'That backup no longer exists.' };

      await expect(firstValueFrom(service.deleteBackup(id))).resolves.toMatchObject({
        status: 'ok',
      });

      await expect(list(service)).resolves.toEqual([]);
      await expect(firstValueFrom(service.readBackup(id))).resolves.toEqual(missing);
      await expect(firstValueFrom(service.deleteBackup(id))).resolves.toEqual(missing);
    });
  });

  describe('reset', () => {
    it('forgets the configuration and the backups, then reloads the page', async () => {
      const service = create();
      service.load(MOUNTED);
      await save(service, titled('Mine'));

      service.reset();

      expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(reload).toHaveBeenCalledOnce();
    });

    it('says so, without reloading, when storage refuses', () => {
      const service = create();
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
        throw new Error('blocked');
      });

      service.reset();

      expect(notifications.error).toHaveBeenCalledOnce();
      expect(reload).not.toHaveBeenCalled();
    });
  });
});
