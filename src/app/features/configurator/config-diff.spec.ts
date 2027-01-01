import {
  DEFAULT_DASHBOARD_CONFIG,
  type DashboardConfig,
  type SelfhostedApp,
} from '../../core/models/dashboard.models';
import { compareBackup, describeChanges, keepRetention } from './config-diff';

describe('restoring a backup', () => {
  const keeping = (backups: number): DashboardConfig => ({
    ...DEFAULT_DASHBOARD_CONFIG,
    settings: { ...DEFAULT_DASHBOARD_CONFIG.settings, backups },
  });

  it('keeps how many copies are kept, whatever the file says', () => {
    expect(keepRetention(keeping(1), keeping(7)).settings.backups).toBe(7);
  });

  it('does not count the retention of the file as a change', () => {
    expect(compareBackup(keeping(7), keeping(1))).toMatchObject({
      summary: 'No changes',
      changes: [],
    });
  });
});

const app = (id: string, name: string): SelfhostedApp => ({
  id,
  name,
  description: '',
  url: `https://${id}.example.test`,
  icon: { type: 'name', value: id },
  category: 'media',
  openNewTab: true,
  tags: [],
  favorite: false,
  healthCheck: false,
});

describe('describeChanges', () => {
  const from: DashboardConfig = {
    ...DEFAULT_DASHBOARD_CONFIG,
    categories: [{ id: 'media', name: 'Media' }],
    applications: [app('plex', 'Plex'), app('sonarr', 'Sonarr')],
  };
  const lines = (to: DashboardConfig) =>
    describeChanges(from, to).map(({ kind, head, detail }) => [kind, head, detail]);

  it('finds nothing between equal configurations', () => {
    expect(describeChanges(from, structuredClone(from))).toEqual([]);
  });

  it('says what would be added, removed and changed, by name and field', () => {
    const to: DashboardConfig = {
      ...from,
      applications: [
        { ...app('sonarr', 'Sonarr'), url: 'https://old.example.test', openNewTab: false },
        app('jellyfin', 'Jellyfin'),
      ],
    };

    expect(lines(to)).toEqual([
      ['add', 'Applications:', 'Jellyfin'],
      ['remove', 'Applications:', 'Plex'],
      ['change', 'Application Sonarr:', 'url, open new tab'],
    ]);
  });

  it('notices a different order of the same items', () => {
    const to = { ...from, applications: [...from.applications].reverse() };

    expect(lines(to)).toEqual([['order', 'Reorders applications', '']]);
  });

  it('shows the values of metadata and settings', () => {
    const to: DashboardConfig = {
      ...from,
      metadata: { ...from.metadata, title: 'Old title' },
      settings: { ...from.settings, showDate: true, searchEngines: ['google'] },
    };

    expect(lines(to)).toEqual([
      ['change', 'Metadata:', 'title (Mando → Old title)'],
      ['change', 'Settings:', 'show date (off → on), search engines (none → google)'],
    ]);
  });
});
