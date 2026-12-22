export default async function ({ page, expect, shot, run }) {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mando Verify');

  const categories = page.getByRole('navigation', { name: 'Categories' });
  const category = (name) => categories.getByRole('button', { name, exact: true });
  const card = (name) => page.getByRole('link', { name, exact: true });
  await expect(categories.getByRole('button', { name: /^(?!Search)/ })).toHaveText([
    'Favorites',
    'Apps',
    'Bookmarks',
    'Media',
    'Network',
  ]);
  await expect(card('Alpha Media')).toHaveAttribute('href', `${run.url}/health`);
  await expect(card('Alpha Media')).toHaveAttribute('target', '_blank');
  await shot('apps');

  await category('Media').click();
  await expect(category('Media')).toHaveAttribute('aria-pressed', 'true');
  await expect(card('Beta Media')).toBeVisible();
  await expect(card('Up Service, online')).toHaveCount(0);
  await shot('media');

  await category('Favorites').click();
  await expect(card('Alpha Media')).toBeVisible();
  await expect(card('Beta Media')).toHaveCount(0);

  await category('Bookmarks').click();
  await expect(card('Docs')).toBeVisible();
  await expect(card('Alpha Media')).toHaveCount(0);
  await shot('bookmarks');
}
