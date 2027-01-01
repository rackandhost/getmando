import { TestBed } from '@angular/core/testing';

import { DEFAULT_DASHBOARD_CONFIG } from '../models/dashboard.models';

import { YamlCodecService } from './yaml-codec.service';

describe('YamlCodecService', () => {
  let service: YamlCodecService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [YamlCodecService] });
    service = TestBed.inject(YamlCodecService);
  });

  it('parses structurally and semantically valid YAML through the shared schema', () => {
    const result = service.parse(
      `metadata:\n  title: Test\n  description: Test\ncategories:\n  - id: media\n    name: Media\napplications:\n  - id: plex\n    name: Plex\n    description: Media server\n    url: https://plex.example.test\n    icon:\n      type: name\n      value: plex\n    category: media\nbookmarks: []\nsettings: {}`,
    );

    expect(result.success).toBe(true);
    if (result.success) expect(result.config.applications[0].favorite).toBe(false);
  });

  it('writes every field in schema order, without unknown keys or blank backgrounds', () => {
    const input = {
      settings: {
        backups: 2,
        darkBackgroundImage: 'night.jpg',
        lightBackgroundImage: '  ',
        searchEngines: ['google' as const],
        showLabels: false,
        showDescriptions: false,
        showAllCategory: false,
        allowBookmarks: true,
        itemsPerRow: 6,
        showDate: true,
        showSeconds: true,
        datePosition: 'bottom' as const,
        dateFormat: 'yyyy',
        layout: 'vertical' as const,
        theme: 'dark' as const,
      },
      bookmarks: [
        {
          tags: [],
          openNewTab: false,
          icon: { value: 'D', type: 'initials' as const },
          url: 'https://docs.example.test',
          description: '',
          name: 'Docs',
          id: 'docs',
        },
      ],
      applications: [
        {
          healthCheckUrl: 'http://192.0.2.2/health',
          healthCheck: true,
          favorite: true,
          tags: ['tv'],
          openNewTab: false,
          category: 'media',
          icon: { value: 'plex', type: 'name' as const },
          url: 'http://192.0.2.1',
          description: 'Media server',
          name: 'Plex',
          id: 'plex',
          unknown: 'dropped',
        },
      ],
      categories: [{ name: 'Media', id: 'media' }],
      metadata: { description: 'Home', title: 'Mando' },
    };

    expect(service.serialize(input)).toBe(
      [
        'metadata:',
        '  title: Mando',
        '  description: Home',
        'categories:',
        '  - id: media',
        '    name: Media',
        'applications:',
        '  - id: plex',
        '    name: Plex',
        '    description: Media server',
        '    url: http://192.0.2.1',
        '    icon:',
        '      type: name',
        '      value: plex',
        '    category: media',
        '    openNewTab: false',
        '    tags:',
        '      - tv',
        '    favorite: true',
        '    healthCheck: true',
        '    healthCheckUrl: http://192.0.2.2/health',
        'bookmarks:',
        '  - id: docs',
        '    name: Docs',
        "    description: ''",
        '    url: https://docs.example.test',
        '    icon:',
        '      type: initials',
        '      value: D',
        '    openNewTab: false',
        '    tags: []',
        'settings:',
        '  theme: dark',
        '  layout: vertical',
        '  dateFormat: yyyy',
        '  datePosition: bottom',
        '  showSeconds: true',
        '  showDate: true',
        '  itemsPerRow: 6',
        '  allowBookmarks: true',
        '  showAllCategory: false',
        '  showDescriptions: false',
        '  showLabels: false',
        '  searchEngines:',
        '    - google',
        '  backups: 2',
        '  darkBackgroundImage: night.jpg',
        '',
      ].join('\n'),
    );
  });

  it('round-trips an application healthCheck flag through serialize and parse', () => {
    const content = service.serialize({
      ...DEFAULT_DASHBOARD_CONFIG,
      categories: [{ id: 'media', name: 'Media' }],
      applications: [
        {
          id: 'plex',
          name: 'Plex',
          description: 'Media server',
          url: 'https://plex.example.test',
          icon: { type: 'name', value: 'plex' },
          category: 'media',
          openNewTab: true,
          tags: [],
          favorite: false,
          healthCheck: true,
        },
      ],
    });

    expect(content).toContain('healthCheck: true');

    const result = service.parse(content);
    expect(result.success).toBe(true);
    if (result.success) expect(result.config.applications[0].healthCheck).toBe(true);
  });

  it('round-trips healthCheckUrl and omits it when unset', () => {
    const application = {
      id: 'plex',
      name: 'Plex',
      description: 'Media server',
      url: 'https://plex.example.test',
      icon: { type: 'name' as const, value: 'plex' },
      category: 'media',
      openNewTab: true,
      tags: [],
      favorite: false,
      healthCheck: true,
    };
    const base = { ...DEFAULT_DASHBOARD_CONFIG, categories: [{ id: 'media', name: 'Media' }] };

    expect(service.serialize({ ...base, applications: [application] })).not.toContain(
      'healthCheckUrl',
    );

    const content = service.serialize({
      ...base,
      applications: [{ ...application, healthCheckUrl: 'https://192.0.2.10:8006' }],
    });
    expect(content).toContain('healthCheckUrl: https://192.0.2.10:8006');

    const result = service.parse(content);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.config.applications[0].healthCheckUrl).toBe('https://192.0.2.10:8006');
    }
  });

  it('returns actionable paths for YAML that violates semantic validation', () => {
    const result = service.parse(
      `metadata: { title: Test, description: Test }\ncategories: [{ id: apps, name: Apps }]\napplications: [{ id: plex, name: Plex, description: Media, url: https://plex.example.test, icon: { type: name, value: plex }, category: apps }]\nbookmarks: []\nsettings: {}`,
    );

    expect(result).toEqual(expect.objectContaining({ success: false }));
    if (!result.success)
      expect(result.errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ path: ['categories', '0', 'id'] })]),
      );
  });

  it('serializes a valid configuration in a deterministic dashboard field order', () => {
    const content = service.serialize({
      ...DEFAULT_DASHBOARD_CONFIG,
      categories: [{ id: 'media', name: 'Media' }],
      applications: [
        {
          id: 'plex',
          name: 'Plex',
          description: 'Media server',
          url: 'https://plex.example.test',
          icon: { type: 'name', value: 'plex' },
          category: 'media',
          openNewTab: true,
          tags: [],
          favorite: false,
          healthCheck: false,
        },
      ],
    });

    expect(content).toContain(
      'metadata:\n  title: Mando\n  description: My Selfhosted Applications\ncategories:',
    );
    expect(content).toContain('applications:\n  - id: plex');
    expect(content).toContain('categories:\n  - id: media\n    name: Media');
    expect(content).not.toContain('icon: /assets/icons/media.svg');
    expect(content).toContain('bookmarks: []\nsettings:');
    expect(content.endsWith('\n')).toBe(true);
  });

  it('omits blank background image overrides so the built-in default applies on load', () => {
    const content = service.serialize({
      ...DEFAULT_DASHBOARD_CONFIG,
      categories: [{ id: 'media', name: 'Media' }],
      applications: [
        {
          id: 'plex',
          name: 'Plex',
          description: 'Media server',
          url: 'https://plex.example.test',
          icon: { type: 'name', value: 'plex' },
          category: 'media',
          openNewTab: true,
          tags: [],
          favorite: false,
          healthCheck: false,
        },
      ],
      settings: {
        ...DEFAULT_DASHBOARD_CONFIG.settings,
        lightBackgroundImage: '',
        darkBackgroundImage: '   ',
      },
    });

    expect(content).not.toContain('lightBackgroundImage');
    expect(content).not.toContain('darkBackgroundImage');
  });

  it('keeps a custom background image override in the serialized settings', () => {
    const content = service.serialize({
      ...DEFAULT_DASHBOARD_CONFIG,
      categories: [{ id: 'media', name: 'Media' }],
      applications: [
        {
          id: 'plex',
          name: 'Plex',
          description: 'Media server',
          url: 'https://plex.example.test',
          icon: { type: 'name', value: 'plex' },
          category: 'media',
          openNewTab: true,
          tags: [],
          favorite: false,
          healthCheck: false,
        },
      ],
      settings: {
        ...DEFAULT_DASHBOARD_CONFIG.settings,
        lightBackgroundImage: 'custom-light.jpg',
        darkBackgroundImage: '',
      },
    });

    expect(content).toContain('lightBackgroundImage: custom-light.jpg');
    expect(content).not.toContain('darkBackgroundImage');
  });

  it('serializes an application URL IconConfig without flattening its type or value', () => {
    const content = service.serialize({
      ...DEFAULT_DASHBOARD_CONFIG,
      categories: [{ id: 'media', name: 'Media' }],
      applications: [
        {
          id: 'plex',
          name: 'Plex',
          description: 'Media server',
          url: 'https://plex.example.test',
          icon: { type: 'url', value: 'https://icons.example.test/plex.svg' },
          category: 'media',
          openNewTab: true,
          tags: [],
          favorite: false,
          healthCheck: false,
        },
      ],
    });

    expect(content).toContain(
      'icon:\n      type: url\n      value: https://icons.example.test/plex.svg',
    );
  });

  describe('layout', () => {
    const configWith = (layout: 'horizontal' | 'vertical') => ({
      ...DEFAULT_DASHBOARD_CONFIG,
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
      settings: { ...DEFAULT_DASHBOARD_CONFIG.settings, layout },
    });

    it('exports the layout right after the theme', () => {
      const content = service.serialize(configWith('vertical'));

      expect(content).toContain('settings:\n  theme: dark\n  layout: vertical\n  dateFormat:');
    });

    it.each(['horizontal', 'vertical'] as const)('round-trips the %s layout', (layout) => {
      const result = service.parse(service.serialize(configWith(layout)));

      expect(result.success).toBe(true);
      if (result.success) expect(result.config.settings.layout).toBe(layout);
    });

    it.each(['auto', 'light', 'catppuccin-mocha'] as const)('round-trips the %s theme', (theme) => {
      const config = configWith('horizontal');
      const content = service.serialize({ ...config, settings: { ...config.settings, theme } });

      expect(content).toContain(`settings:\n  theme: ${theme}\n`);

      const result = service.parse(content);

      expect(result.success).toBe(true);
      if (result.success) expect(result.config.settings.theme).toBe(theme);
    });
  });
});
