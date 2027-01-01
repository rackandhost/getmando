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
  const titleOf = (yaml: string | undefined) => TestBed.inject(YamlCodecService).parse(yaml ?? '');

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

    it('is kept for the next visit', () => {
      const service = create();
      service.load(MOUNTED);

      expect(service.save(titled('Mine'))).toBe(true);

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

    it('reports a failed save and keeps what there was', () => {
      const service = create();
      service.load(MOUNTED);
      service.save(titled('First'));
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });

      expect(service.save(titled('Second'))).toBe(false);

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
    const titles = (service: DemoService) =>
      service.listBackups().map(({ id }) => {
        const parsed = titleOf(service.readBackup(id));
        return parsed.success ? parsed.config.metadata.title : 'invalid';
      });

    it('keeps the mounted configuration on the first save, then the newest first', () => {
      const service = create();
      service.load(MOUNTED);

      service.save(titled('One'));
      service.save(titled('Two'));

      expect(titles(service)).toEqual(['One', MOUNTED.metadata.title]);
      expect(service.listBackups()[0].id).toMatch(/^dashboard-\d{8}-\d{6}-[0-9a-f]{6}\.yaml$/);
    });

    it('adds none when nothing changed', () => {
      const service = create();
      service.load(MOUNTED);
      service.save(titled('One'));

      service.save(titled('One'));

      expect(service.listBackups()).toHaveLength(1);
    });

    it('drops the oldest beyond the retention', () => {
      const service = create();
      service.load(MOUNTED);

      for (const title of ['One', 'Two', 'Three']) service.save(titled(title, 2));

      expect(titles(service)).toEqual(['Two', 'One']);
    });

    it('with a retention of 0 adds none and deletes none', () => {
      const service = create();
      service.load(MOUNTED);
      service.save(titled('One'));

      service.save(titled('Two', 0));

      expect(titles(service)).toEqual([MOUNTED.metadata.title]);
    });

    it('has nothing to keep when there was no configuration', () => {
      const service = create();
      service.load(undefined);

      service.save(titled('One'));

      expect(service.listBackups()).toEqual([]);
    });

    it('deletes one, and says when it is not there', () => {
      const service = create();
      service.load(MOUNTED);
      service.save(titled('One'));
      const [{ id }] = service.listBackups();

      expect(service.deleteBackup(id)).toBe(true);

      expect(service.listBackups()).toEqual([]);
      expect(service.readBackup(id)).toBeUndefined();
      expect(service.deleteBackup(id)).toBe(false);
    });
  });

  describe('reset', () => {
    it('forgets the configuration and the backups, then reloads the page', () => {
      const service = create();
      service.load(MOUNTED);
      service.save(titled('Mine'));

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
