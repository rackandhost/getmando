import { render, screen, waitFor, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { dump } from 'js-yaml';
import { of } from 'rxjs';

import { expectNoAxeViolations } from '../../../../testing/a11y';
import {
  DEFAULT_DASHBOARD_CONFIG,
  type DashboardConfig,
} from '../../../core/models/dashboard.models';
import { ConfigExportService } from '../../../core/services/config-export.service';
import {
  ConfigWriteService,
  type ServerCapabilities,
} from '../../../core/services/config-write.service';
import { DemoService } from '../../../core/services/demo.service';
import { NotificationService } from '../../../core/services/notification.service';
import { BackupListComponent } from './backup-list.component';

const NEWER = 'dashboard-20261231-101500-aaaaaa.yaml';
const OLDER = 'dashboard-20261230-101500-bbbbbb.yaml';
const READY: ServerCapabilities = { reachable: true, write: true, hasBackups: true };
const SAVED: DashboardConfig = {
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
const withTitle = (title: string) => dump({ ...SAVED, metadata: { ...SAVED.metadata, title } });

describe('BackupListComponent', () => {
  const entries = [
    { id: NEWER, createdAt: '2026-12-31T10:15:00Z', size: 10 },
    { id: OLDER, createdAt: '2026-12-30T10:15:00Z', size: 10 },
  ];
  const files: Record<string, string> = {
    [NEWER]: withTitle('Before'),
    [OLDER]: dump(SAVED),
  };
  const service = {
    hasToken: vi.fn(),
    setToken: vi.fn(),
    listBackups: vi.fn(),
    readBackup: vi.fn(),
    deleteBackup: vi.fn(),
  };
  const exporter = { download: vi.fn() };
  const notifications = { success: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.resetAllMocks();
    service.hasToken.mockReturnValue(true);
    service.listBackups.mockReturnValue(of({ status: 'ok', value: entries }));
    service.readBackup.mockImplementation((id: string) => of({ status: 'ok', value: files[id] }));
    service.deleteBackup.mockReturnValue(of({ status: 'ok', value: undefined }));
  });

  const setup = async (
    capabilities: ServerCapabilities | undefined = READY,
    saved: DashboardConfig | null = SAVED,
    inEditor: string | null = null,
  ) => {
    const on = { restored: vi.fn(), deleted: vi.fn() };
    const view = await render(BackupListComponent, {
      inputs: { capabilities, saved: saved ?? undefined, inEditor },
      on,
      providers: [
        { provide: ConfigWriteService, useValue: service },
        { provide: ConfigExportService, useValue: exporter },
        { provide: NotificationService, useValue: notifications },
      ],
    });
    await view.fixture.whenStable();
    return { view, on, user: userEvent.setup() };
  };
  const rows = () =>
    within(screen.getByRole('list', { name: 'Backups' }))
      .getAllByRole('listitem')
      .filter((item) => item.parentElement?.getAttribute('aria-label') === 'Backups');
  const changes = () =>
    within(screen.getByRole('list', { name: 'What restoring changes' })).getAllByRole('listitem');
  const button = (name: RegExp, row = 0) => within(rows()[row]).getByRole('button', { name });

  it('says the backups are in this browser in the demo', async () => {
    await render(BackupListComponent, {
      inputs: { capabilities: { ...READY, hasBackups: false }, saved: SAVED },
      providers: [
        { provide: ConfigWriteService, useValue: service },
        { provide: DemoService, useValue: { isDemo: () => true } },
      ],
    });

    expect(screen.getByText(/Every save keeps the previous version/)).toHaveTextContent(
      'in this browser',
    );
  });

  it.each<[string, ServerCapabilities, RegExp]>([
    ['there are none', { ...READY, hasBackups: false }, /No backups yet/],
    ['the server has no token', { ...READY, write: false }, /Backups need writing on the server/],
    ['the server does not answer', { ...READY, reachable: false }, /server cannot be reached/],
  ])('says why there is nothing to list when %s', async (_case, capabilities, message) => {
    await setup(capabilities);

    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Backups' })).not.toBeInTheDocument();
    expect(service.listBackups).not.toHaveBeenCalled();
  });

  it('says that saving makes none when the retention is 0', async () => {
    await setup(
      { ...READY, hasBackups: false },
      { ...SAVED, settings: { ...SAVED.settings, backups: 0 } },
    );

    expect(screen.getByText(/saving makes none/)).toBeInTheDocument();
  });

  it('asks for the token in place, and lists once it has it', async () => {
    service.hasToken.mockReturnValue(false);
    const { user } = await setup();
    expect(service.listBackups).not.toHaveBeenCalled();
    service.hasToken.mockReturnValue(true);

    await user.type(screen.getByLabelText('Write token'), ' secret ');
    await user.click(screen.getByRole('button', { name: 'Unlock backups' }));

    expect(service.setToken).toHaveBeenCalledExactlyOnceWith('secret');
    await waitFor(() => expect(rows()).toHaveLength(2));
  });

  it('counts the differences of each backup and opens the newest one', async () => {
    const { view } = await setup();

    expect(rows()[0]).toHaveTextContent('Latest');
    expect(rows()[0]).toHaveTextContent('1 change');
    expect(rows()[1]).toHaveTextContent('No changes');
    expect(changes().map((line) => line.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      '~Changes Metadata: title (Mando → Before)',
    ]);
    expect(screen.getByText('2 of 5 kept')).toBeInTheDocument();
    await expectNoAxeViolations(view.container);
  });

  it('opens one backup at a time and closes it again', async () => {
    const { user } = await setup();
    const older = () => button(/^30 Dec 2026/, 1);

    await user.click(older());
    expect(older()).toHaveAttribute('aria-expanded', 'true');
    expect(rows()[1]).toHaveTextContent('would change nothing');
    expect(rows()[0]).not.toHaveTextContent('Metadata');

    await user.click(older());
    expect(older()).toHaveAttribute('aria-expanded', 'false');
    expect(rows()[1]).not.toHaveTextContent('would change nothing');
  });

  it.each<[string, DashboardConfig | null, string, RegExp]>([
    ['the backup is not valid', SAVED, 'metadata: [', /not a valid configuration/],
    ['nothing valid is saved', null, withTitle('Before'), /nothing to compare with/],
  ])('explains that there is no comparison when %s', async (_case, saved, file, message) => {
    service.readBackup.mockReturnValue(of({ status: 'ok', value: file }));

    await setup(READY, saved);

    expect(rows()[0]).toHaveTextContent(message);
    expect(button(/^Restore backup/)).toBeEnabled();
  });

  it('reads a backup again when it is opened after failing to', async () => {
    service.readBackup.mockReturnValueOnce(of({ status: 'error', message: 'Offline.' }));
    const { user } = await setup();
    const newest = () => button(/^31 Dec 2026/);
    expect(rows()[0]).toHaveTextContent('could not be read');

    await user.click(newest());
    await user.click(newest());

    await waitFor(() => expect(rows()[0]).toHaveTextContent('1 change'));
  });

  it('marks the backup the draft came from', async () => {
    await setup(READY, SAVED, OLDER);

    expect(rows()[1]).toHaveTextContent('In editor');
    expect(rows()[0]).not.toHaveTextContent('In editor');
  });

  it('hands the chosen backup to be restored, and downloads it as it was kept', async () => {
    const { user, on } = await setup();

    await user.click(button(/^Restore backup/, 1));
    await user.click(button(/^Download backup/, 1));

    expect(on.restored).toHaveBeenCalledExactlyOnceWith({
      id: OLDER,
      createdAt: '2026-12-30T10:15:00Z',
      content: files[OLDER],
    });
    expect(exporter.download).toHaveBeenCalledExactlyOnceWith(files[OLDER], OLDER);
  });

  it('deletes only after confirming, and moves focus to the neighbour', async () => {
    const { user, on } = await setup();

    await user.click(button(/^Delete backup/));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(service.deleteBackup).not.toHaveBeenCalled();
    expect(button(/^Delete backup/)).toHaveFocus();

    await user.click(button(/^Delete backup/));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(service.deleteBackup).toHaveBeenCalledExactlyOnceWith(NEWER);
    expect(rows()).toHaveLength(1);
    await waitFor(() => expect(button(/^Restore backup/)).toHaveFocus());
    expect(on.deleted).toHaveBeenCalledOnce();
  });

  it('asks for the token again when the server rejects it', async () => {
    service.listBackups.mockReturnValue(
      of({ status: 'unauthorized', message: 'The write token was rejected.' }),
    );

    await setup();

    expect(notifications.error).toHaveBeenCalledWith('The write token was rejected.');
    expect(screen.getByLabelText('Write token')).toBeInTheDocument();
  });
});
