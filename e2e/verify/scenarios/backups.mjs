import { readFile, writeFile } from 'node:fs/promises';

export default async function ({ page, expect, shot, run }) {
  await page.goto('/configure');
  const restore = page.getByRole('button', { name: 'Restore backup' });
  await expect(restore).toBeDisabled();
  await expect(restore).toHaveAccessibleDescription('No backups yet');

  const title = page.getByRole('textbox', { name: 'Dashboard title' });
  const save = page.getByRole('button', { name: 'Save', exact: true });
  const notifications = page.getByRole('region', { name: 'Notifications' });
  const original = await readFile(run.configPath, 'utf8');

  await title.fill('Mando Changed');
  await save.click();
  await page.getByRole('textbox', { name: 'Write token' }).fill(run.token);
  await page.getByRole('button', { name: 'Save token & save' }).click();
  await expect(restore, 'enabled without a reload').toBeEnabled();

  await restore.click();
  const list = page.getByRole('list', { name: 'Backups' });
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await shot('list');

  const toggle = list.getByRole('button', { name: /^Changes in / });
  await toggle.click();
  await expect(
    page.getByRole('list', { name: 'What restoring changes' }).getByRole('listitem'),
    'the title is the only thing that differs',
  ).toHaveText(['Changes metadata: title (Mando Changed → Mando Verify)']);
  await shot('changes');
  await toggle.click();

  const downloading = page.waitForEvent('download');
  await list.getByRole('button', { name: /^Download / }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^dashboard-\d{8}-\d{6}-[0-9a-f]{6}\.yaml$/);
  expect(await readFile(await download.path(), 'utf8'), 'byte for byte').toBe(original);

  await list.getByRole('button', { name: /^Restore / }).click();
  await expect(title).toHaveValue('Mando Verify');
  expect((await run.readConfig()).metadata.title, 'restoring writes nothing').toBe('Mando Changed');
  await shot('restored');

  await save.click();
  await expect(notifications).toContainText('Configuration saved to the server.');
  await expect(list.getByRole('listitem'), 'the open list follows the save').toHaveCount(2);
  expect((await run.readConfig()).metadata.title).toBe('Mando Verify');
  await expect(page.getByRole('status').filter({ hasText: 'unsaved' })).toHaveText(
    'No unsaved changes',
  );

  // A broken file on disk is when a backup is needed most.
  await writeFile(run.configPath, 'metadata: [');
  await page.reload();
  await restore.click();
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await list
    .getByRole('button', { name: /^Changes in / })
    .first()
    .click();
  await expect(list).toContainText('nothing to compare with');
  await page.reload();
  await restore.click();

  for (const left of [1, 0]) {
    await list
      .getByRole('button', { name: /^Delete / })
      .first()
      .click();
    await page.getByRole('button', { name: /^Confirm deleting / }).click();
    await expect.poll(async () => (await run.readBackups()).length).toBe(left);
  }
  await expect(restore).toBeDisabled();
  await expect(restore).toBeFocused();
  await shot('emptied');
}
