import {
  DEFAULT_DASHBOARD_CONFIG,
  type DashboardConfig,
  type SelfhostedApp,
} from '../../core/models/dashboard.models';
import { describeChanges } from './config-diff';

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
  const saved: DashboardConfig = {
    ...DEFAULT_DASHBOARD_CONFIG,
    categories: [{ id: 'media', name: 'Media' }],
    applications: [app('plex', 'Plex'), app('sonarr', 'Sonarr')],
  };

  it('finds nothing between equal configurations', () => {
    expect(describeChanges(saved, structuredClone(saved))).toEqual([]);
  });

  it('says what restoring would add, remove and change, by name and field', () => {
    const backup: DashboardConfig = {
      ...saved,
      applications: [
        { ...app('sonarr', 'Sonarr'), url: 'https://old.example.test', openNewTab: false },
        app('jellyfin', 'Jellyfin'),
      ],
    };

    expect(describeChanges(saved, backup)).toEqual([
      'Adds applications: Jellyfin',
      'Removes applications: Plex',
      'Changes application Sonarr: url, open new tab',
    ]);
  });

  it('notices a different order of the same items', () => {
    const backup = { ...saved, applications: [...saved.applications].reverse() };

    expect(describeChanges(saved, backup)).toEqual(['Reorders applications']);
  });

  it('shows the values of metadata and settings, ignoring the retention that Restore keeps', () => {
    const backup: DashboardConfig = {
      ...saved,
      metadata: { ...saved.metadata, title: 'Old title' },
      settings: {
        ...saved.settings,
        backups: 1,
        showDate: true,
        searchEngines: ['google'],
      },
    };

    expect(describeChanges(saved, backup)).toEqual([
      'Changes metadata: title (Mando → Old title)',
      'Changes settings: show date (off → on), search engines (none → google)',
    ]);
  });
});
