import { writeFile } from 'node:fs/promises';

export default async function ({ page, expect, shot, run }) {
  await page.goto('/');
  // The browser polls no faster than every 5 s, so the first badges can take one cycle.
  const options = { timeout: 15_000 };
  await expect(page.getByRole('link', { name: 'Up Service, online' })).toBeVisible(options);
  await expect(page.getByRole('link', { name: 'Down Service, offline' })).toBeVisible(options);
  await expect(page.getByRole('link', { name: 'Alpha Media', exact: true })).toBeVisible();
  await shot('badges');

  await page.keyboard.press('/');
  await expect(page.getByRole('combobox', { name: 'Search' })).toBeFocused();
  await page.keyboard.type('service');
  const dialog = page.getByRole('dialog', { name: 'Search' });
  // Chromium puts a space before the comma here: the state is an absolutely positioned (sr-only) span.
  await expect(dialog.getByRole('option', { name: /^Up Service ?, online/ })).toBeVisible();
  await expect(dialog.getByRole('option', { name: /^Down Service ?, offline/ })).toBeVisible();
  await shot('search');

  const body = await (await page.request.get('/api/status')).json();
  await writeFile(`${run.evidence}/api-status.json`, `${JSON.stringify(body, null, 2)}\n`);
  expect(Object.keys(body.apps).sort()).toEqual(['down', 'up']);
  for (const entry of Object.values(body.apps)) {
    expect(Object.keys(entry).sort(), 'no URLs leak').toEqual(['checkedAt', 'status']);
  }
}
