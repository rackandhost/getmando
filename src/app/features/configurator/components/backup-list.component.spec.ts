import { render, screen, waitFor } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { of } from 'rxjs';

import { expectNoAxeViolations } from '../../../../testing/a11y';
import { ConfigExportService } from '../../../core/services/config-export.service';
import {
  ConfigWriteService,
  type ServerCapabilities,
} from '../../../core/services/config-write.service';
import { NotificationService } from '../../../core/services/notification.service';
import { BackupListComponent } from './backup-list.component';

const NEWER = 'dashboard-20261231-101500-aaaaaa.yaml';
const OLDER = 'dashboard-20261230-101500-bbbbbb.yaml';
const READY: ServerCapabilities = { reachable: true, write: true, hasBackups: true };

describe('BackupListComponent', () => {
  const entries = [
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
  const exporter = { download: vi.fn() };
  const notifications = { success: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.resetAllMocks();
    service.hasToken.mockReturnValue(true);
    service.listBackups.mockReturnValue(of({ status: 'ok', value: entries }));
    service.readBackup.mockReturnValue(of({ status: 'ok', value: '# kept\nmetadata: {}\n' }));
    service.deleteBackup.mockReturnValue(of({ status: 'ok', value: undefined }));
  });

  const setup = async (capabilities: ServerCapabilities | undefined = READY) => {
    const on = {
      restored: vi.fn(),
      deleted: vi.fn(),
      promptRequested: vi.fn(),
      promptClosed: vi.fn(),
    };
    const view = await render(BackupListComponent, {
      inputs: { capabilities, promptOpen: false },
      on,
      providers: [
        { provide: ConfigWriteService, useValue: service },
        { provide: ConfigExportService, useValue: exporter },
        { provide: NotificationService, useValue: notifications },
      ],
    });
    return { view, on, user: userEvent.setup() };
  };
  const trigger = () => screen.getByRole('button', { name: 'Restore backup' });

  it.each<[string, ServerCapabilities, string]>([
    ['there are none', { ...READY, hasBackups: false }, 'No backups yet'],
    ['the server has no token', { ...READY, write: false }, 'CONFIG_WRITE_TOKEN'],
    ['the server is unreachable', { ...READY, reachable: false }, 'cannot be reached'],
  ])('is unavailable and says why when %s', async (_label, capabilities, reason) => {
    const { user } = await setup(capabilities);

    await user.click(trigger());

    expect(trigger()).toHaveAttribute('aria-disabled', 'true');
    expect(trigger()).toHaveAccessibleDescription(new RegExp(reason));
    expect(service.listBackups).not.toHaveBeenCalled();
  });

  it('asks for the token first, then lists', async () => {
    service.hasToken.mockReturnValue(false);
    const { view, on, user } = await setup();

    await user.click(trigger());
    expect(on.promptRequested).toHaveBeenCalledOnce();
    expect(service.listBackups).not.toHaveBeenCalled();

    view.fixture.componentRef.setInput('promptOpen', true);
    view.fixture.detectChanges();
    await user.type(screen.getByLabelText('Write token'), 'secret');
    await user.click(screen.getByRole('button', { name: 'Save token & continue' }));

    expect(service.setToken).toHaveBeenCalledWith('secret');
    expect(on.promptClosed).toHaveBeenCalledOnce();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('asks for the token again when the server rejects it', async () => {
    service.listBackups.mockReturnValue(of({ status: 'unauthorized', message: 'Rejected.' }));
    const { on, user } = await setup();

    await user.click(trigger());

    expect(notifications.error).toHaveBeenCalledWith('Rejected.');
    expect(on.promptRequested).toHaveBeenCalledOnce();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('lists newest first and hands over the content of the backup to restore', async () => {
    const { view, on, user } = await setup();
    await user.click(trigger());

    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent(NEWER);
    expect(items[1]).toHaveTextContent(OLDER);
    await expectNoAxeViolations(view.container);

    await user.click(screen.getByRole('button', { name: `Restore ${OLDER}` }));

    expect(service.readBackup).toHaveBeenCalledWith(OLDER);
    expect(on.restored).toHaveBeenCalledWith('# kept\nmetadata: {}\n');
  });

  it('downloads the exact content under the backup name', async () => {
    const { user } = await setup();
    await user.click(trigger());

    await user.click(screen.getByRole('button', { name: `Download ${NEWER}` }));

    expect(exporter.download).toHaveBeenCalledWith('# kept\nmetadata: {}\n', NEWER);
  });

  it('deletes only after confirmation, moving focus to the neighbouring row', async () => {
    const { view, on, user } = await setup();
    await user.click(trigger());

    await user.click(screen.getByRole('button', { name: `Delete ${NEWER}` }));
    expect(service.deleteBackup).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: `Confirm deleting ${NEWER}` }));

    expect(service.deleteBackup).toHaveBeenCalledWith(NEWER);
    expect(on.deleted).toHaveBeenCalledOnce();
    await view.fixture.whenStable();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: `Restore ${OLDER}` })).toHaveFocus(),
    );
  });

  it('keeps the backup on Cancel, and moves focus to Restore backup after the last one', async () => {
    service.listBackups.mockReturnValue(of({ status: 'ok', value: [entries[0]] }));
    const { user } = await setup();
    await user.click(trigger());

    await user.click(screen.getByRole('button', { name: `Delete ${NEWER}` }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(service.deleteBackup).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: `Delete ${NEWER}` })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: `Delete ${NEWER}` }));
    await user.click(screen.getByRole('button', { name: `Confirm deleting ${NEWER}` }));

    await waitFor(() => expect(trigger()).toHaveFocus());
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('refreshes an open list when the server state changes', async () => {
    const { view, user } = await setup();
    await user.click(trigger());
    service.listBackups.mockReturnValue(of({ status: 'ok', value: [entries[1]] }));

    view.fixture.componentRef.setInput('capabilities', { ...READY });
    view.fixture.detectChanges();

    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
  });
});
