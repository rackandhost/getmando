export default async function ({ page, expect, shot }) {
  await page.goto('/');
  const html = page.locator('html');
  const picker = page.getByRole('dialog', { name: 'Choose a theme' });
  const trigger = page.getByRole('button', { name: /^Change theme/ }).filter({ visible: true });
  const stored = () => page.evaluate(() => localStorage.getItem('dashboard-theme'));
  await expect(html).toHaveAttribute('data-theme', 'dark');

  await trigger.click();
  await expect(picker).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(html).not.toHaveAttribute('data-theme', 'dark');
  await shot('preview');
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  expect(await stored()).toBeNull();

  await trigger.click();
  await page.keyboard.press('ArrowDown');
  await expect(html).not.toHaveAttribute('data-theme', 'dark');
  const chosen = await html.getAttribute('data-theme');
  await page.keyboard.press('Enter');
  await expect(picker).toBeHidden();
  expect(await stored()).toBe(chosen);

  await page.reload();
  await expect(html).toHaveAttribute('data-theme', chosen);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await shot('persisted');
}
