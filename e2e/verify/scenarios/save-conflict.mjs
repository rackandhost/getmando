import { readFile, writeFile } from 'node:fs/promises';

export default async function ({ page, expect, shot, run }) {
  const title = page.getByRole('textbox', { name: 'Dashboard title' });
  const save = page.getByRole('button', { name: 'Save', exact: true });
  const alert = page.getByRole('alert').filter({ hasText: 'Not saved' });
  const status = page.locator('app-save-bar').getByRole('status');
  /** Someone else's edit by hand, accents and all, while the editor is open. */
  const editOnDisk = async (from, to) => {
    const content = await readFile(run.configPath, 'utf8');
    await writeFile(run.configPath, content.replace(from, to));
  };

  await page.goto('/configure');
  await expect(title).toHaveValue('Mando Verify');
  await title.fill('Mine');
  await editOnDisk('Mando Verify', 'Théirs');

  run.expectConsoleError(/status of 412 .*\/api\/config$/);
  await save.click();
  await page.getByRole('textbox', { name: 'Write token' }).fill(run.token);
  await page.getByRole('button', { name: 'Save token & save' }).click();
  await expect(alert).toBeVisible();
  expect((await run.readConfig()).metadata.title, 'a refused save writes nothing').toBe('Théirs');
  expect(await run.readBackups()).toEqual([]);
  await expect(title).toHaveValue('Mine');
  await shot('refused');

  await page.getByRole('button', { name: 'Load the server version' }).click();
  await expect(title).toHaveValue('Théirs');
  await expect(alert).toHaveCount(0);

  await title.fill('Mine again');
  await editOnDisk('Théirs', 'Théirs again');
  await save.click();
  await page.getByRole('button', { name: 'Overwrite' }).click();
  await expect(status).toContainText('Saved');
  expect((await run.readConfig()).metadata.title).toBe('Mine again');
  expect((await run.readBackups()).map((backup) => backup.metadata.title)).toEqual([
    'Théirs again',
  ]);

  // The answer to a save names the new version: the next one needs no reload.
  await title.fill('And once more');
  await save.click();
  await expect(status).toContainText('Saved');
  expect((await run.readConfig()).metadata.title).toBe('And once more');
  await shot('saved');
}
