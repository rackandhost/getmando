// Regenerates the screenshots shown in README.md (`screenshots/*.webp`) from a production build.
//
//   npm run build -- --configuration production
//   npm run screenshots
//
// The script serves `dist` itself (`e2e/serve.mjs`) and draws every frame from the committed example
// configuration (`config/dashboard.example.yaml`), with a status badge on every application but one
// (the first of the fourth), a fixed clock, and the real dashboard-icons CDN, so the machine needs
// network access. The window is 1440 x 980 CSS px at 1.5x (2160 x 1470), the phone 390 x 844 at 2x.
//
// Environment: `CHROME_PATH` (Chromium executable, default: the one Playwright installed),
// `BASE_URL` (use a server that is already running instead of starting one).
//
// The landing page keeps its own capture script with the same example data (`scripts/capture-gallery.mjs`
// in the getmando-web repository).
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as yaml from 'js-yaml';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'screenshots');
const PORT = 4311;
const BASE = process.env.BASE_URL ?? `http://localhost:${PORT}`;
const THEME_KEY = 'dashboard-theme';
const DOWN = new Set(['mosquitto']);
const CHECKED_AT = '2026-12-06T10:00:00.000Z';
const DESKTOP = { width: 1440, height: 980, scale: 1.5 };
const PHONE = { width: 390, height: 844, scale: 2 };

const example = yaml.load(await readFile(path.join(ROOT, 'config/dashboard.example.yaml'), 'utf8'));

/** Each README image: file name (without extension), route, layout, theme, viewport and an optional step. */
const SHOTS = [
  { name: 'dashboard', layout: 'horizontal', theme: 'dark' },
  { name: 'dashboard_vertical', layout: 'vertical', theme: 'dark' },
  { name: 'search', layout: 'horizontal', theme: 'dark', step: openSearch },
  {
    name: 'configurator_layout',
    route: '/configure',
    layout: 'vertical',
    theme: 'dark',
    step: openLayoutPicker,
  },
  { name: 'dashboard_light', layout: 'horizontal', theme: 'light' },
  { name: 'dashboard_vertical_light', layout: 'vertical', theme: 'light' },
  { name: 'dashboard_mocha', layout: 'horizontal', theme: 'catppuccin-mocha' },
  { name: 'dashboard_vertical_mocha', layout: 'vertical', theme: 'catppuccin-mocha' },
  { name: 'configurator', route: '/configure', layout: 'horizontal', theme: 'dark' },
  { name: 'dashboard_vertical_mobile', layout: 'vertical', theme: 'dark', view: PHONE },
];

async function openSearch(page) {
  await page.keyboard.press('/');
  await page.getByRole('combobox').fill('home');
}

async function openLayoutPicker(page) {
  await page
    .getByRole('link', { name: /Settings/ })
    .or(page.getByRole('button', { name: /^03\s*Settings/ }))
    .first()
    .click();
  await page.waitForTimeout(1200);
  await page
    .getByRole('button', { name: /layouts$/ })
    .first()
    .click();
}

async function startServer() {
  const server = spawn(process.execPath, [path.join(ROOT, 'e2e/serve.mjs'), String(PORT)], {
    stdio: 'ignore',
  });
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      await fetch(BASE);
      return server;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  server.kill();
  throw new Error(`The static server did not answer at ${BASE}. Did you run the production build?`);
}

const server = process.env.BASE_URL ? undefined : await startServer();
let browser;

try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--no-sandbox'],
  });
  await mkdir(OUT, { recursive: true });
  // WebP encoding happens in a page: Chromium is already here and no image library is a dependency.
  const encoder = await browser.newPage();

  for (const shot of SHOTS) {
    const view = shot.view ?? DESKTOP;
    const config = structuredClone(example);
    config.settings.layout = shot.layout;
    config.settings.theme = shot.theme;
    const apps = {};
    config.applications.forEach((app, index) => {
      if (index === 3) return;
      app.healthCheck = true;
      apps[app.id] = { status: DOWN.has(app.id) ? 'down' : 'up', checkedAt: CHECKED_AT };
    });

    const context = await browser.newContext({
      viewport: { width: view.width, height: view.height },
      deviceScaleFactor: view.scale,
    });
    const page = await context.newPage();
    // `setFixedTime` freezes `Date` only: `clock.install` also stops the timers the page needs to render.
    await page.clock.setFixedTime(new Date('2026-12-06T10:00:00'));
    await page.addInitScript(
      ([key, value]) => localStorage.setItem(key, value),
      [THEME_KEY, shot.theme],
    );
    await page.route('**/config/dashboard.yaml', (route) =>
      route.fulfill({ contentType: 'text/yaml', body: yaml.dump(config) }),
    );
    await page.route('**/api/capabilities', (route) => route.fulfill({ json: { write: true } }));
    await page.route('**/api/status', (route) =>
      route.fulfill({ json: { intervalMs: 60000, apps } }),
    );

    await page.goto(BASE + (shot.route ?? '/'), { waitUntil: 'load' });
    await page.getByRole('heading', { level: 1 }).first().waitFor();
    await page.evaluate(() => globalThis.document.fonts.ready);
    await shot.step?.(page);
    // Icons load lazily: wait for the ones in view, but never forever (the CDN may be unreachable).
    await page.evaluate(() =>
      Promise.race([
        new Promise((resolve) => setTimeout(resolve, 8000)),
        Promise.all(
          [...globalThis.document.images]
            .filter((image) => {
              const box = image.getBoundingClientRect();
              return box.top < globalThis.innerHeight && box.bottom > 0 && !image.complete;
            })
            .map((image) => new Promise((resolve) => (image.onload = image.onerror = resolve))),
        ),
      ]),
    );
    await page.waitForTimeout(800);

    const png = await page.screenshot();
    const webp = await encoder.evaluate(async (base64) => {
      const bitmap = await globalThis.createImageBitmap(
        await (await fetch(`data:image/png;base64,${base64}`)).blob(),
      );
      const canvas = new globalThis.OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000)
        text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(text);
    }, png.toString('base64'));

    const file = path.join(OUT, `${shot.name}.webp`);
    await writeFile(file, Buffer.from(webp, 'base64'));
    console.log(path.relative(ROOT, file));
    await context.close();
  }
} finally {
  await browser?.close();
  server?.kill();
}
