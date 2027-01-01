import { expect, test } from './fixtures';

test('the built page links a manifest the browser accepts, with icons that load', async ({
  dashboard,
}) => {
  await dashboard.open({ layout: 'horizontal', theme: 'light', width: 1440 });
  const { page } = dashboard;

  const devtools = await page.context().newCDPSession(page);
  const { url, errors, data } = await devtools.send('Page.getAppManifest');
  expect(url).toBe(new URL('/manifest.webmanifest', page.url()).href);
  expect(errors).toEqual([]);

  // `src/testing/pwa.spec.ts` holds the shape of this file.
  const manifest: { icons: { src: string; sizes: string }[] } = JSON.parse(data ?? '');
  const { icons } = manifest;
  const sources = [
    ...icons.map(({ src }) => src),
    await page.locator('link[rel="apple-touch-icon"]').getAttribute('href'),
  ];
  const sizes = await page.evaluate(
    (paths) =>
      Promise.all(
        paths.map(async (path) => {
          const image = new Image();
          image.src = new URL(path ?? '', document.baseURI).href;
          await image.decode();
          return `${image.naturalWidth}x${image.naturalHeight}`;
        }),
      ),
    sources,
  );
  expect(sizes).toEqual([...icons.map((icon) => icon.sizes), '180x180']);

  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#F3F1EC');
});
