import { expect, test } from './fixtures';
import { LAYOUTS } from './states';

for (const layout of LAYOUTS) {
  test(`a demo visitor saves, restores a backup and resets, all in the browser (${layout})`, async ({
    dashboard,
  }) => {
    const { page } = dashboard;
    const writes: string[] = [];
    page.on('request', (request) => {
      if (request.method() !== 'GET') writes.push(`${request.method()} ${request.url()}`);
    });
    const heading = page.getByRole('heading', { level: 1 });
    const title = page.getByRole('textbox', { name: 'Dashboard title' });
    const save = async () => {
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(
        page.getByRole('region', { name: 'Notifications' }).getByText('Configuration saved.'),
      ).toBeVisible();
    };

    await dashboard.open({ route: '/configure', layout, theme: 'dark', width: 1440, demo: true });
    await title.fill('Mine');
    await save();
    await expect(page.getByLabel('Write token')).toHaveCount(0);

    await page.goto('/');
    await expect(heading).toHaveText('Mine');

    await page.goto('/configure');
    await page.getByRole('button', { name: /^Restore backup from/ }).click();
    await expect(title).toHaveValue('My dashboard');
    await save();
    await page.goto('/');
    await expect(heading).toHaveText('My dashboard');

    await page.goto('/configure');
    await title.fill('Mine again');
    await save();
    await page.getByRole('button', { name: 'Reset demo' }).click();
    await page.getByRole('button', { name: 'Delete and reset' }).click();
    await expect(title).toHaveValue('My dashboard');
    await expect(page.getByText('No backups yet')).toBeVisible();

    expect(writes).toEqual([]);
  });
}
