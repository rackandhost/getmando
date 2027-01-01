import { promises as fs } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { DEFAULT_THEME, themeInfo } from '../app/core/themes/theme.registry';

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose: string;
}

const PUBLIC = path.join(process.cwd(), 'public');
const DEFAULT_BACKGROUND = themeInfo(DEFAULT_THEME).swatch.bg;

async function readManifest(): Promise<Record<string, unknown> & { icons: ManifestIcon[] }> {
  return JSON.parse(await fs.readFile(path.join(PUBLIC, 'manifest.webmanifest'), 'utf8'));
}

/** Width and height from the PNG header (IHDR is always the first chunk). */
async function pngSize(file: string): Promise<string> {
  const data = await fs.readFile(path.join(PUBLIC, file));
  return `${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`;
}

async function readIndex(): Promise<Document> {
  const html = await fs.readFile(path.join(process.cwd(), 'src/index.html'), 'utf8');
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('web app manifest', () => {
  it('describes a standalone app named Mando that opens at the root', async () => {
    expect(await readManifest()).toMatchObject({
      id: '/',
      start_url: '/',
      scope: '/',
      name: 'Mando',
      short_name: 'Mando',
      description: 'A simple and beautiful dashboard',
      display: 'standalone',
      background_color: DEFAULT_BACKGROUND,
      theme_color: DEFAULT_BACKGROUND,
    });
  });

  it('declares 192 and 512 icons and a 512 maskable one', async () => {
    const { icons } = await readManifest();

    expect(icons.map((icon) => [icon.sizes, icon.purpose])).toEqual([
      ['192x192', 'any'],
      ['512x512', 'any'],
      ['512x512', 'maskable'],
    ]);
  });

  it('names PNG files that exist with the declared size', async () => {
    const { icons } = await readManifest();

    for (const icon of icons) {
      expect(icon.type).toBe('image/png');
      expect(await pngSize(icon.src)).toBe(icon.sizes);
    }
  });
});

describe('index.html install metadata', () => {
  it('links the manifest with credentials, so an authenticating proxy lets it through', async () => {
    const link = (await readIndex()).querySelector('link[rel="manifest"]');

    expect(link?.getAttribute('href')).toBe('manifest.webmanifest');
    expect(link?.getAttribute('crossorigin')).toBe('use-credentials');
  });

  it('links a 180x180 apple touch icon', async () => {
    const link = (await readIndex()).querySelector('link[rel="apple-touch-icon"]');

    expect(await pngSize(link?.getAttribute('href') ?? 'missing')).toBe('180x180');
  });

  it("declares the default theme's background as theme colour", async () => {
    const meta = (await readIndex()).querySelector('meta[name="theme-color"]');

    expect(meta?.getAttribute('content')).toBe(DEFAULT_BACKGROUND);
  });
});
