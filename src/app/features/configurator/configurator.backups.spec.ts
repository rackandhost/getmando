import { TestBed } from '@angular/core/testing';
import { dump } from 'js-yaml';
import { of } from 'rxjs';

import { DEFAULT_DASHBOARD_CONFIG } from '../../core/models/dashboard.models';
import { ConfigWriteService } from '../../core/services/config-write.service';
import { NotificationService } from '../../core/services/notification.service';
import { ConfiguratorBackups } from './configurator.backups';

const NEWER = 'dashboard-20261231-101500-aaaaaa.yaml';
const OLDER = 'dashboard-20261230-101500-bbbbbb.yaml';
const FILE = dump({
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
    },
  ],
});
const REJECTED = { status: 'unauthorized', message: 'The write token was rejected.' } as const;

describe('ConfiguratorBackups', () => {
  const listed = [
    { id: NEWER, createdAt: '2026-12-31T10:15:00Z', size: 10 },
    { id: OLDER, createdAt: '2026-12-30T10:15:00Z', size: 10 },
  ];
  const service = {
    hasToken: vi.fn(),
    setToken: vi.fn(),
    listBackups: vi.fn(),
    readBackup: vi.fn(),
    deleteBackup: vi.fn(),
  };
  const notifications = { success: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.resetAllMocks();
    service.hasToken.mockReturnValue(true);
    service.listBackups.mockReturnValue(of({ status: 'ok', value: listed }));
    service.readBackup.mockReturnValue(of({ status: 'ok', value: FILE }));
    service.deleteBackup.mockReturnValue(of({ status: 'ok', value: undefined }));
  });

  const setup = () => {
    TestBed.configureTestingModule({
      providers: [
        ConfiguratorBackups,
        { provide: ConfigWriteService, useValue: service },
        { provide: NotificationService, useValue: notifications },
      ],
    });
    return TestBed.inject(ConfiguratorBackups);
  };
  const ids = (backups: ConfiguratorBackups) => backups.entries()?.map((entry) => entry.id);

  it('lists the backups with their configuration, reading each file once', async () => {
    const backups = setup();

    await backups.refresh();
    await backups.refresh();

    expect(ids(backups)).toEqual([NEWER, OLDER]);
    expect(backups.entries()?.[0].content).toMatchObject({ categories: [{ id: 'media' }] });
    expect(service.readBackup).toHaveBeenCalledTimes(2);
  });

  it('tells a file that is not a valid configuration from one it could not read', async () => {
    service.readBackup.mockImplementation((id: string) =>
      of(
        id === NEWER
          ? { status: 'ok', value: 'metadata: [' }
          : { status: 'error', message: 'Offline.' },
      ),
    );
    const backups = setup();

    await backups.refresh();

    expect(backups.entries()?.map((entry) => entry.content)).toEqual([null, 'unreadable']);
  });

  it('reads again a backup it could not read, on the next listing', async () => {
    service.readBackup.mockReturnValueOnce(of({ status: 'error', message: 'Offline.' }));
    const backups = setup();

    await backups.refresh();
    await backups.refresh();

    expect(backups.entries()?.[0].content).toMatchObject({ categories: [{ id: 'media' }] });
  });

  it('asks the server for nothing without a token, and lists once given one', async () => {
    service.hasToken.mockReturnValue(false);
    const backups = setup();

    await backups.refresh();
    expect(backups.locked()).toBe(true);
    expect(service.listBackups).not.toHaveBeenCalled();

    await backups.unlock('secret');
    expect(service.setToken).toHaveBeenCalledExactlyOnceWith('secret');
    expect(backups.locked()).toBe(false);
    expect(ids(backups)).toEqual([NEWER, OLDER]);
  });

  it('locks and forgets the list when the token is rejected', async () => {
    const backups = setup();
    await backups.refresh();
    service.deleteBackup.mockReturnValue(of(REJECTED));

    await expect(backups.remove(NEWER)).resolves.toBe(false);

    expect(backups.locked()).toBe(true);
    expect(backups.entries()).toBeNull();
    expect(notifications.error).toHaveBeenCalledExactlyOnceWith(REJECTED.message);
  });

  it('drops a deleted backup and keeps one that could not be deleted', async () => {
    const backups = setup();
    await backups.refresh();

    await expect(backups.remove(NEWER)).resolves.toBe(true);
    service.deleteBackup.mockReturnValue(of({ status: 'error', message: 'Disk is read-only.' }));
    await expect(backups.remove(OLDER)).resolves.toBe(false);

    expect(ids(backups)).toEqual([OLDER]);
    expect(notifications.success).toHaveBeenCalledExactlyOnceWith('Backup deleted.');
    expect(notifications.error).toHaveBeenCalledExactlyOnceWith('Disk is read-only.');
  });

  it('gives the file as it was kept, and reports why it cannot', async () => {
    const backups = setup();

    await expect(backups.read(NEWER)).resolves.toBe(FILE);
    service.readBackup.mockReturnValue(
      of({ status: 'error', message: 'That backup no longer exists.' }),
    );
    await expect(backups.read(NEWER)).resolves.toBeUndefined();

    expect(notifications.error).toHaveBeenCalledExactlyOnceWith('That backup no longer exists.');
  });
});
