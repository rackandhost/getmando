// launch: --demo
export default async function ({ page, expect, shot, run }) {
  const writes = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') writes.push(`${request.method()} ${request.url()}`);
  });
  const heading = page.getByRole('heading', { level: 1 });
  const title = page.getByRole('textbox', { name: 'Dashboard title' });
  const notice = page.getByRole('region', { name: 'Demo' });
  const save = async () => {
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Notifications' })).toContainText(
      'Configuration saved.',
    );
  };
  const mounted = await run.readConfig();

  await page.goto('/');
  await expect(heading).toHaveText('Mando Verify');
  await expect(notice).toContainText('saved only in this browser');
  await shot('first-visit');

  await page.goto('/configure');
  await title.fill('Only in this browser');
  await save();
  await expect(page.getByRole('textbox', { name: 'Write token' })).toHaveCount(0);
  await shot('saved');

  await page.goto('/');
  await expect(heading).toHaveText('Only in this browser');

  await page.goto('/configure');
  await page.getByRole('button', { name: /^Restore backup from/ }).click();
  await expect(title).toHaveValue('Mando Verify');
  await shot('restored');

  // The token is configured on purpose: the server has to refuse it by itself.
  const headers = { 'x-config-token': run.token };
  expect(run.token).not.toBe('');
  const write = await page.request.post('/api/config', { headers, data: mounted });
  expect(write.status()).toBe(401);
  expect((await page.request.get('/api/backups', { headers })).status()).toBe(401);

  await notice.getByRole('button', { name: 'Reset demo' }).click();
  await shot('confirm-reset');
  await notice.getByRole('button', { name: 'Delete and reset' }).click();
  await expect(title).toHaveValue('Mando Verify');
  await expect(page.getByText('No backups yet')).toBeVisible();
  await shot('reset');

  expect(writes).toEqual([]);
  expect(await run.readConfig()).toEqual(mounted);
  expect(await run.readBackups()).toEqual([]);
}
