import { promises as fs } from 'node:fs';
import path from 'node:path';

import { expect, test as base, type Page } from '@playwright/test';
import * as yaml from 'js-yaml';

export { expect };

/** The same key the app reads (`ThemeService`) to apply the device's own theme choice. */
const THEME_STORAGE_KEY = 'dashboard-theme';
const FIXED_TIME = new Date('2026-01-15T10:00:00');
/**
 * The one third-party origin the app talks on purpose: icons of type `name` come from this CDN.
 * Tests answer it with a 1x1 PNG, so it never leaves the machine and is not counted as an escape.
 */
const ICON_CDN = 'https://cdn.jsdelivr.net';
const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGPo6p/5HwAGCwKyQm/xQQAAAABJRU5ErkJggg==',
  'base64',
);
const EXAMPLE_PATH = path.join(process.cwd(), 'config/dashboard.example.yaml');

export interface OpenOptions {
  route?: '/' | '/configure';
  layout: 'horizontal' | 'vertical';
  theme: string;
  width: number;
  height?: number;
  /** The sidecar answers as a public demo (`DEMO_MODE`). */
  demo?: boolean;
  /** Replaces parts of the example configuration before the app loads it. */
  override?: (config: Record<string, unknown>) => void;
}

class Dashboard {
  constructor(readonly page: Page) {}

  async open({ route = '/', layout, theme, width, height = 900, demo, override }: OpenOptions) {
    const config = yaml.load(await fs.readFile(EXAMPLE_PATH, 'utf8')) as Record<string, unknown>;
    const settings = config['settings'] as Record<string, unknown>;
    settings['layout'] = layout;
    override?.(config);

    await this.page.setViewportSize({ width, height });
    await this.page.clock.install({ time: FIXED_TIME });
    await this.page.addInitScript(
      ([key, value]) => {
        // Only the first load: a reload must keep the choice the page itself stored.
        if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value);
      },
      [THEME_STORAGE_KEY, theme],
    );
    await this.page.route('**/config/dashboard.yaml', (handler) =>
      handler.fulfill({ contentType: 'text/yaml', body: yaml.dump(config) }),
    );
    await this.page.route(`${ICON_CDN}/**`, (handler) =>
      handler.fulfill({ contentType: 'image/png', body: PIXEL_PNG }),
    );
    await this.page.route('**/api/capabilities', (handler) =>
      handler.fulfill({
        json: demo ? { write: false, hasBackups: false, demo: true } : { write: true },
      }),
    );
    await this.page.route('**/api/status', (handler) =>
      handler.fulfill({ json: { intervalMs: 60_000, apps: {} } }),
    );

    await this.page.goto(route);
    // The app is interactive once its page heading is rendered (the startup initializer has run).
    await expect(this.page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await this.page.evaluate(() => document.fonts.ready);
  }
}

export const test = base.extend<{ dashboard: Dashboard }>({
  dashboard: async ({ page, baseURL }, use) => {
    const external: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      const isOwn = url.origin === new URL(baseURL ?? '').origin;
      if (!isOwn && url.origin !== ICON_CDN && url.protocol !== 'data:') {
        external.push(request.url());
      }
    });

    await use(new Dashboard(page));

    expect(external, 'requests to other origins').toEqual([]);
  },
});
