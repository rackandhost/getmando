// launch: --no-config
export default async function ({ page, expect, shot, run }) {
  run.expectConsoleError(/status of 404 .*\/config\/dashboard\.yaml$/);
  const answer = page.waitForResponse('**/config/dashboard.yaml');
  await page.goto('/');
  expect((await answer).status(), 'launch with --no-config').toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mando');
  const notifications = page.getByRole('region', { name: 'Notifications' });
  await expect(notifications.getByRole('status')).toHaveCount(0);
  await expect(notifications.getByRole('alert')).toHaveCount(0);
  await shot('defaults');

  await expect(page.getByRole('heading', { name: 'Your dashboard is empty' })).toBeVisible();
  await page.getByRole('link', { name: 'Open the configurator' }).click();
  await expect(page.getByRole('button', { name: 'Start empty' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reload saved' })).toHaveCount(0);
  await shot('configurator');
}
