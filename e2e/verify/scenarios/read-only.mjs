// launch: --no-token
export default async function ({ page, expect, shot, run }) {
  expect(run.token, 'launch with --no-token').toBe('');
  await page.goto('/configure');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await expect(page.getByText(/Save is off/)).toBeVisible();
  await shot('save-disabled');

  await page.getByRole('button', { name: 'Copy YAML' }).click();
  await expect(page.getByRole('region', { name: 'Notifications' })).toContainText(
    'YAML copied to the clipboard.',
  );
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Mando Verify');
  await shot('copied');

  // The disabled button is only the UI half: the server must refuse the write on its own.
  const refused = await page.request.post('/api/config', {
    headers: { 'x-config-token': 'guess' },
    data: await run.readConfig(),
  });
  expect(refused.status()).toBe(401);
}
