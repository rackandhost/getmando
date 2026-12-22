export default async function ({ page, expect, shot, run }) {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mando Verify');
  const dialog = page.getByRole('dialog', { name: 'Search' });
  const field = page.getByRole('combobox', { name: 'Search' });
  const options = dialog.getByRole('option');

  await page.keyboard.press('/');
  await expect(field).toBeFocused();
  await page.keyboard.type('alpha');
  await expect(options).toHaveText([/Alpha Media/, /Search “alpha” on DuckDuckGo/]);
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await shot('results');

  const popup = page.waitForEvent('popup');
  await page.keyboard.press('Enter');
  const opened = await popup;
  await expect(opened).toHaveURL(`${run.url}/health`);
  await opened.close();
  await expect(dialog).toBeHidden();

  const trigger = page.getByRole('button', { name: /^Search/ }).filter({ visible: true });
  await trigger.click();
  // Typing before the dialog has focused its field drops the characters.
  await expect(field).toBeFocused();
  await page.keyboard.type('zzz');
  await expect(options).toHaveText([/Search “zzz” on DuckDuckGo/]);
  await shot('web-only');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.getByRole('link', { name: 'Beta Media', exact: true })).toBeVisible();
}
