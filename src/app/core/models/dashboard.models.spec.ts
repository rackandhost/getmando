import { THEME_SETTINGS } from '../themes/theme.registry';

import {
  computeConfigVersion,
  DashboardConfig,
  DashboardConfigSchema,
  DashboardSettingsSchema,
  DEFAULT_DASHBOARD_CONFIG,
  toCanonicalYaml,
} from './dashboard.models';

const validConfig = (): DashboardConfig => ({
  ...DEFAULT_DASHBOARD_CONFIG,
  categories: [{ id: 'media', name: 'Media' }],
  bookmarks: [],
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
});

describe('toCanonicalYaml', () => {
  it('writes a field the schema outputs without being told about it', () => {
    const config = DashboardConfigSchema.parse(validConfig());
    const extended = { ...config, metadata: { ...config.metadata, subtitle: 'New field' } };

    expect(toCanonicalYaml(extended)).toContain('  subtitle: New field\n');
  });
});

describe('DashboardConfigSchema semantic validation', () => {
  it('accepts configurations with permitted unique IDs and existing categories', () => {
    expect(DashboardConfigSchema.safeParse(validConfig()).success).toBe(true);
  });

  it.each([
    [
      'category',
      (config: ReturnType<typeof validConfig>) => {
        config.categories.push({ id: 'media', name: 'More media' });
      },
      ['categories', 1, 'id'],
    ],
    [
      'application',
      (config: ReturnType<typeof validConfig>) => {
        config.applications.push({ ...config.applications[0], id: 'plex', name: 'Plex duplicate' });
      },
      ['applications', 1, 'id'],
    ],
    [
      'bookmark',
      (config: ReturnType<typeof validConfig>) => {
        config.bookmarks.push({
          id: 'plex',
          name: 'Docs',
          description: '',
          url: 'https://docs.example.test',
          icon: { type: 'url', value: 'https://docs.example.test/icon.svg' },
          openNewTab: true,
          tags: [],
        });
      },
      ['bookmarks', 0, 'id'],
    ],
  ])('rejects duplicate %s IDs with the affected item path', (_kind, arrange, expectedPath) => {
    const config = validConfig();
    arrange(config);

    const result = DashboardConfigSchema.safeParse(config);

    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues).toEqual(
        expect.arrayContaining([expect.objectContaining({ path: expectedPath })]),
      );
  });

  it('rejects applications assigned to a nonexistent category', () => {
    const config = validConfig();
    config.applications[0].category = 'missing';

    const result = DashboardConfigSchema.safeParse(config);

    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ path: ['applications', 0, 'category'] }),
        ]),
      );
  });

  it.each(['apps', 'bookmarks', 'favorites'])(
    'rejects the reserved virtual category ID %s',
    (id) => {
      const config = validConfig();
      config.categories[0].id = id;

      const result = DashboardConfigSchema.safeParse(config);

      expect(result.success).toBe(false);
      if (!result.success)
        expect(result.error.issues).toEqual(
          expect.arrayContaining([expect.objectContaining({ path: ['categories', 0, 'id'] })]),
        );
    },
  );

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
  ])('rejects application URLs using the %s scheme', (url) => {
    const config = validConfig();
    config.applications[0].url = url;

    const result = DashboardConfigSchema.safeParse(config);

    expect(result.success).toBe(false);
  });

  it('rejects bookmark URLs using the javascript: scheme', () => {
    const config = validConfig();
    config.bookmarks = [
      {
        id: 'docs',
        name: 'Docs',
        description: '',
        url: 'javascript:alert(document.cookie)',
        icon: { type: 'name', value: 'docs' },
        openNewTab: true,
        tags: [],
      },
    ];

    const result = DashboardConfigSchema.safeParse(config);

    expect(result.success).toBe(false);
  });

  it('rejects icon URLs using the javascript: scheme', () => {
    const config = validConfig();
    config.applications[0].icon = { type: 'url', value: 'javascript:alert(1)' };

    const result = DashboardConfigSchema.safeParse(config);

    expect(result.success).toBe(false);
  });

  it('defaults healthCheck to false when absent from an application', () => {
    const { healthCheck: _omitted, ...application } = validConfig().applications[0];

    const result = DashboardConfigSchema.safeParse({
      ...validConfig(),
      applications: [application],
    });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.applications[0].healthCheck).toBe(false);
  });

  it('round-trips an application with healthCheck: true', () => {
    const config = validConfig();
    config.applications[0].healthCheck = true;

    const result = DashboardConfigSchema.safeParse(config);

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.applications[0].healthCheck).toBe(true);
  });

  it('rejects a non-boolean healthCheck value', () => {
    const config = validConfig();
    const application = {
      ...config.applications[0],
      healthCheck: 'yes',
    } as unknown as (typeof config.applications)[number];

    const result = DashboardConfigSchema.safeParse({ ...config, applications: [application] });

    expect(result.success).toBe(false);
  });

  it('keeps healthCheckUrl optional and rejects non-http schemes', () => {
    const config = validConfig();
    expect(DashboardConfigSchema.safeParse(config).success).toBe(true);

    config.applications[0].healthCheckUrl = 'https://192.0.2.10:8006';
    const accepted = DashboardConfigSchema.safeParse(config);
    expect(accepted.success).toBe(true);
    if (accepted.success) {
      expect(accepted.data.applications[0].healthCheckUrl).toBe('https://192.0.2.10:8006');
    }

    config.applications[0].healthCheckUrl = 'javascript:alert(1)';
    expect(DashboardConfigSchema.safeParse(config).success).toBe(false);
  });

  it('accepts http/https URLs for applications, bookmarks, and URL icons', () => {
    const config = validConfig();
    config.applications[0].icon = { type: 'url', value: 'https://example.test/icon.png' };
    config.bookmarks = [
      {
        id: 'docs',
        name: 'Docs',
        description: '',
        url: 'https://docs.example.test',
        icon: { type: 'url', value: 'http://docs.example.test/icon.svg' },
        openNewTab: true,
        tags: [],
      },
    ];

    expect(DashboardConfigSchema.safeParse(config).success).toBe(true);
  });
});

describe('DashboardSettingsSchema layout', () => {
  const withSettings = (settings: Record<string, unknown>) => ({
    ...validConfig(),
    settings,
  });

  it('defaults to the horizontal layout when the key is absent', () => {
    const result = DashboardConfigSchema.safeParse(withSettings({}));

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.settings.layout).toBe('horizontal');
  });

  it.each(['horizontal', 'vertical'] as const)('accepts the %s layout', (layout) => {
    const result = DashboardConfigSchema.safeParse(withSettings({ layout }));

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.settings.layout).toBe(layout);
  });

  it('rejects an unknown layout and reports the setting path', () => {
    const result = DashboardConfigSchema.safeParse(withSettings({ layout: 'sideways' }));

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path.join('.'))).toContain('settings.layout');
    }
  });

  it('keeps horizontal as the layout of the built-in default configuration', () => {
    expect(DEFAULT_DASHBOARD_CONFIG.settings.layout).toBe('horizontal');
  });
});

describe('DashboardSettingsSchema theme', () => {
  const withSettings = (settings: Record<string, unknown>) => ({
    ...validConfig(),
    settings,
  });

  it('defaults to dark when the key is absent', () => {
    const result = DashboardConfigSchema.safeParse(withSettings({}));

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.settings.theme).toBe('dark');
  });

  it.each(['auto', 'dark', 'light', 'catppuccin-mocha'] as const)(
    'accepts %s and keeps it as written',
    (theme) => {
      const result = DashboardConfigSchema.safeParse(withSettings({ theme }));

      expect(result.success).toBe(true);
      if (result.success) expect(result.data.settings.theme).toBe(theme);
    },
  );

  it('rejects an unknown theme and reports the setting path', () => {
    const result = DashboardConfigSchema.safeParse(withSettings({ theme: 'neon' }));

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path)).toContainEqual(['settings', 'theme']);
    }
  });

  it('accepts exactly the registry settings', () => {
    for (const theme of THEME_SETTINGS) {
      expect(DashboardConfigSchema.safeParse(withSettings({ theme })).success).toBe(true);
    }
  });
});

describe('computeConfigVersion', () => {
  it('tells two texts apart and ignores a byte order mark', () => {
    const text = 'metadata:\n  title: Café\n';

    expect(computeConfigVersion(text)).toMatch(/^[0-9a-f]{8}$/);
    expect(computeConfigVersion(`\uFEFF${text}`)).toBe(computeConfigVersion(text));
    expect(computeConfigVersion(`${text} `)).not.toBe(computeConfigVersion(text));
  });
});

describe('DashboardSettingsSchema backups', () => {
  it('keeps five backups for a file written before the setting existed', () => {
    expect(DashboardSettingsSchema.parse({}).backups).toBe(5);
  });

  it.each([0, 50])('accepts %s', (backups) => {
    expect(DashboardSettingsSchema.safeParse({ backups }).success).toBe(true);
  });

  it.each([-1, 51, 2.5, '3'])('rejects %s', (backups) => {
    expect(DashboardSettingsSchema.safeParse({ backups }).success).toBe(false);
  });
});
