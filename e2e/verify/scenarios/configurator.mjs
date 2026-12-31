import { copyFile } from 'node:fs/promises';

export default async function ({ page, expect, shot, run }) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Open configurator' }).click();
  await expect(page).toHaveURL(/\/configure$/);
  await expect(page.getByRole('button', { name: 'Reload saved' })).toBeVisible();

  await page.getByRole('textbox', { name: 'Dashboard title' }).fill('Mando Saved');
  await page.getByRole('button', { name: 'Edit Beta Media' }).click();
  await page.getByRole('textbox', { name: 'Application name for Beta Media' }).fill('Gamma Media');
  await page.getByRole('button', { name: /2 layouts/ }).click();
  await page.getByRole('radio', { name: /^Vertical/ }).check({ force: true });
  await shot('draft');
  expect((await run.readConfig()).metadata.title, 'editing alone writes nothing').toBe(
    'Mando Verify',
  );

  const notifications = page.getByRole('region', { name: 'Notifications' });
  const save = page.getByRole('button', { name: 'Save', exact: true });
  // By role: the error toast's Dismiss button also has "write token" in its label.
  const token = page.getByRole('textbox', { name: 'Write token' });
  const confirm = page.getByRole('button', { name: 'Save token & save' });

  run.expectConsoleError(/status of 401 .*\/api\/config$/);
  await save.click();
  await token.fill('wrong-token');
  await confirm.click();
  await expect(notifications).toContainText('The write token was rejected.');
  expect((await run.readConfig()).metadata.title, 'a 401 writes nothing').toBe('Mando Verify');
  await shot('rejected');

  await token.fill(run.token);
  await confirm.click();
  await expect(notifications).toContainText(
    'Configuration saved. The previous version is now the latest backup.',
  );
  await shot('saved');

  const saved = await run.readConfig();
  expect(saved.metadata.title).toBe('Mando Saved');
  expect(saved.settings.layout).toBe('vertical');
  expect(saved.applications.map((app) => app.name)).toContain('Gamma Media');
  const backups = await run.readBackups();
  expect(backups.map((backup) => backup.metadata.title)).toEqual(['Mando Verify']);
  await copyFile(run.configPath, `${run.evidence}/dashboard.saved.yaml`);

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mando Saved');
  await expect(page.getByRole('link', { name: 'Gamma Media', exact: true })).toBeVisible();
  await shot('dashboard-after-reload');
}
