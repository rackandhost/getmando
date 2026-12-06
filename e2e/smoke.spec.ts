import { expect, test } from './fixtures';

test('the dashboard shows its title and the applications of the example', async ({ dashboard }) => {
  await dashboard.open({ layout: 'horizontal', theme: 'dark', width: 1440 });

  await expect(dashboard.page.getByRole('heading', { level: 1 })).toHaveText('My dashboard');
  await expect(dashboard.page.getByRole('link', { name: /Plex/ })).toBeVisible();
});
