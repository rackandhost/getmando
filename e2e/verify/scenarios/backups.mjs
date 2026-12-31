import { readFile, writeFile } from 'node:fs/promises';

export default async function ({ page, expect, shot, run }) {
  await page.goto('/configure');
  await expect(page.getByText('No backups yet')).toBeVisible();

  const title = page.getByRole('textbox', { name: 'Dashboard title' });
  const save = page.getByRole('button', { name: 'Save', exact: true });
  const notifications = page.getByRole('region', { name: 'Notifications' });
  const status = page.locator('app-save-bar').getByRole('status');
  const original = await readFile(run.configPath, 'utf8');

  await title.fill('Mando Changed');
  await expect(status).toContainText('1 unsaved change');
  await save.click();
  await page.getByRole('textbox', { name: 'Write token' }).fill(run.token);
  await page.getByRole('button', { name: 'Save token & save' }).click();

  const list = page.getByRole('list', { name: 'Backups' });
  const rows = list.locator(':scope > li');
  await expect(rows, 'listed without a reload').toHaveCount(1);
  await expect(rows).toContainText('1 change');
  await expect(
    page.getByRole('list', { name: 'What restoring changes' }).getByRole('listitem'),
    'the title is the only thing that differs',
  ).toHaveText([/Metadata: title \(Mando Changed → Mando Verify\)/]);
  await shot('list');

  const downloading = page.waitForEvent('download');
  await list.getByRole('button', { name: /^Download backup/ }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^dashboard-\d{8}-\d{6}-[0-9a-f]{6}\.yaml$/);
  expect(await readFile(await download.path(), 'utf8'), 'byte for byte').toBe(original);

  await list.getByRole('button', { name: /^Restore backup/ }).click();
  await expect(title).toHaveValue('Mando Verify');
  await expect(status).toContainText('Backup loaded into the editor');
  await expect(rows).toContainText('In editor');
  expect((await run.readConfig()).metadata.title, 'restoring writes nothing').toBe('Mando Changed');
  await shot('restored');

  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(title).toHaveValue('Mando Changed');
  await list.getByRole('button', { name: /^Restore backup/ }).click();

  await save.click();
  await expect(notifications).toContainText(
    'Configuration saved. The previous version is now the latest backup.',
  );
  await expect(rows, 'the list follows the save').toHaveCount(2);
  expect((await run.readConfig()).metadata.title).toBe('Mando Verify');
  await expect(status).toContainText('Saved');

  // A broken file on disk is when a backup is needed most.
  run.expectConsoleError(/Failed to load dashboard config: Error: Failed to parse YAML/);
  await writeFile(run.configPath, 'metadata: [');
  await page.reload();
  await expect(rows).toHaveCount(2);
  await expect(list).toContainText('nothing to compare with');

  for (const left of [1, 0]) {
    await list
      .getByRole('button', { name: /^Delete backup/ })
      .first()
      .click();
    await list.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect.poll(async () => (await run.readBackups()).length).toBe(left);
  }
  await expect(page.getByText('No backups yet')).toBeVisible();
  await shot('emptied');
}
