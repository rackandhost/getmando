import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { LAYOUTS } from './states';

/** Lets what a key press set in motion (signals, effects, the dialog opening) run before a negative check. */
const flush = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 50))),
      ),
  );

const WIDE = { theme: 'dark', width: 1440 } as const;

test.describe('search shortcut', () => {
  for (const layout of LAYOUTS) {
    test(`/ opens the search modal on the ${layout} dashboard`, async ({ dashboard }) => {
      await dashboard.open({ layout, ...WIDE });

      await dashboard.page.keyboard.press('/');

      await expect(dashboard.page.getByRole('dialog', { name: 'Search' })).toBeVisible();
      await expect(dashboard.page.getByRole('combobox', { name: 'Search' })).toBeFocused();
    });
  }

  test('Shift+7 on a layout where / needs Shift opens it', async ({ dashboard }) => {
    await dashboard.open({ layout: 'horizontal', ...WIDE });

    // Playwright types the US character for a key; a Spanish layout produces `/` with Shift+7.
    await dashboard.page.evaluate(() =>
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: '/', code: 'Digit7', shiftKey: true, bubbles: true }),
      ),
    );

    await expect(dashboard.page.getByRole('dialog', { name: 'Search' })).toBeVisible();
  });

  test('/ does nothing on the configurator', async ({ dashboard }) => {
    await dashboard.open({ route: '/configure', layout: 'horizontal', ...WIDE });

    await dashboard.page.keyboard.press('/');
    await flush(dashboard.page);

    await expect(dashboard.page.getByRole('dialog')).toHaveCount(0);
  });

  for (const chord of ['Control+/', 'Meta+/', 'Alt+/']) {
    test(`${chord} is left to the browser`, async ({ dashboard }) => {
      await dashboard.open({ layout: 'horizontal', ...WIDE });

      await dashboard.page.keyboard.press(chord);
      await flush(dashboard.page);

      await expect(dashboard.page.getByRole('dialog', { name: 'Search' })).toBeHidden();
    });
  }

  test('/ typed into a field is typed, not a shortcut', async ({ dashboard }) => {
    await dashboard.open({ layout: 'horizontal', ...WIDE });
    // The dashboard has no text field of its own outside its dialogs; add one to stand for any.
    await dashboard.page.evaluate(() => {
      const field = document.createElement('input');
      field.setAttribute('aria-label', 'Scratch field');
      document.body.append(field);
      field.focus();
    });

    await dashboard.page.keyboard.press('/');
    await flush(dashboard.page);

    await expect(dashboard.page.getByRole('dialog', { name: 'Search' })).toBeHidden();
    await expect(dashboard.page.getByRole('textbox', { name: 'Scratch field' })).toHaveValue('/');
  });

  test('/ with the theme picker open does not open the search, from its field or its button', async ({
    dashboard,
  }) => {
    await dashboard.open({ layout: 'horizontal', ...WIDE });
    await dashboard.page
      .getByRole('button', { name: /^Change theme/ })
      .locator('visible=true')
      .first()
      .click();
    const picker = dashboard.page.getByRole('dialog', { name: 'Choose a theme' });
    const search = dashboard.page.getByRole('dialog', { name: 'Search' });

    // From the picker's text field (an editable target) ...
    await dashboard.page.keyboard.press('/');
    await flush(dashboard.page);
    await expect(search).toBeHidden();
    await expect(picker).toBeVisible();

    // ... and from its Close button, which is not editable: only the open dialog keeps it closed.
    await dashboard.page.keyboard.press('Tab');
    await expect(picker.getByRole('button', { name: 'Close ESC' })).toBeFocused();
    await dashboard.page.keyboard.press('/');
    await flush(dashboard.page);
    await expect(search).toBeHidden();
    await expect(picker).toBeVisible();
  });
});

test.describe('search modal', () => {
  test('Escape closes it and returns focus to the trigger', async ({ dashboard }) => {
    await dashboard.open({ layout: 'horizontal', ...WIDE });
    const trigger = dashboard.page
      .getByRole('button', { name: /^Search/ })
      .locator('visible=true')
      .first();

    await dashboard.page.keyboard.press('/');
    await expect(dashboard.page.getByRole('dialog', { name: 'Search' })).toBeVisible();
    await dashboard.page.keyboard.press('Escape');

    await expect(dashboard.page.getByRole('dialog', { name: 'Search' })).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('the arrow keys move and wrap the highlight, and Enter opens the result in a new tab', async ({
    dashboard,
    context,
  }) => {
    await context.route('https://plex.example.com/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>Plex</title>' }),
    );
    await dashboard.open({ layout: 'horizontal', ...WIDE });
    await dashboard.page.keyboard.press('/');
    await expect(dashboard.page.getByRole('combobox', { name: 'Search' })).toBeFocused();
    await dashboard.page.keyboard.type('p');
    const modal = dashboard.page.getByRole('dialog', { name: 'Search' });
    const options = modal.getByRole('option');
    const selected = modal.locator('[role="option"][aria-selected="true"]');
    const count = await options.count();
    expect(count).toBeGreaterThan(2);

    const first = await selected.getAttribute('id');
    await dashboard.page.keyboard.press('ArrowDown');
    await expect(selected).not.toHaveAttribute('id', first ?? '');
    await dashboard.page.keyboard.press('ArrowUp');
    await expect(selected).toHaveAttribute('id', first ?? '');
    await dashboard.page.keyboard.press('ArrowUp');
    await expect(selected).toHaveAttribute('id', (await options.last().getAttribute('id')) ?? '');

    await dashboard.page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    // The dialog's `close` event runs after it is hidden; focus returning to the trigger is the
    // sign that it has run (query cleared), and a key pressed sooner would race it.
    await expect(
      dashboard.page
        .getByRole('button', { name: /^Search/ })
        .locator('visible=true')
        .first(),
    ).toBeFocused();
    await dashboard.page.keyboard.press('/');
    await expect(dashboard.page.getByRole('combobox', { name: 'Search' })).toBeFocused();
    await dashboard.page.keyboard.type('plex');
    const popup = dashboard.page.waitForEvent('popup');
    await dashboard.page.keyboard.press('Enter');

    expect((await popup).url()).toBe('https://plex.example.com/');
  });
});

test.describe('theme picker', () => {
  const open = async (page: import('@playwright/test').Page) => {
    await page
      .getByRole('button', { name: /^Change theme/ })
      .locator('visible=true')
      .first()
      .click();
    await expect(page.getByRole('dialog', { name: 'Choose a theme' })).toBeVisible();
  };
  const html = (page: import('@playwright/test').Page) => page.locator('html');

  test('the arrow keys preview a theme and Enter applies it, for good', async ({ dashboard }) => {
    await dashboard.open({ layout: 'horizontal', ...WIDE });
    await open(dashboard.page);

    await dashboard.page.keyboard.press('ArrowDown');
    await expect(html(dashboard.page)).not.toHaveAttribute('data-theme', 'dark');
    const previewed = await html(dashboard.page).getAttribute('data-theme');
    await dashboard.page.keyboard.press('Enter');

    await expect(dashboard.page.getByRole('dialog', { name: 'Choose a theme' })).toBeHidden();
    await expect(html(dashboard.page)).toHaveAttribute('data-theme', previewed ?? '');
    await dashboard.page.reload();
    await expect(html(dashboard.page)).toHaveAttribute('data-theme', previewed ?? '');
  });

  test('Escape restores the theme that was in force', async ({ dashboard }) => {
    await dashboard.open({ layout: 'horizontal', ...WIDE });
    await open(dashboard.page);

    await dashboard.page.keyboard.press('ArrowDown');
    await expect(html(dashboard.page)).not.toHaveAttribute('data-theme', 'dark');
    await dashboard.page.keyboard.press('Escape');

    await expect(dashboard.page.getByRole('dialog', { name: 'Choose a theme' })).toBeHidden();
    await expect(html(dashboard.page)).toHaveAttribute('data-theme', 'dark');
  });
});

test.describe('configurator', () => {
  test('starts from the saved configuration when there is one', async ({ dashboard }) => {
    await dashboard.open({ route: '/configure', layout: 'horizontal', ...WIDE });
    const page = dashboard.page;

    await expect(page.getByRole('button', { name: 'Reload saved configuration' })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'unsaved' })).toHaveText(
      'No unsaved changes',
    );
    const save = page.getByRole('button', { name: 'Save', exact: true });
    await expect(save).toBeDisabled();

    await page.getByRole('textbox', { name: 'Dashboard title' }).fill('Edited');
    await expect(save).toBeEnabled();
  });

  for (const layout of ['horizontal', 'vertical'] as const) {
    test(`a focused field stays above the save bar at 390 px, ${layout} layout`, async ({
      dashboard,
    }) => {
      await dashboard.open({ route: '/configure', layout, width: 390, height: 844 });
      const page = dashboard.page;
      const save = page.getByRole('button', { name: 'Save', exact: true });
      await expect(save).toBeInViewport();

      // Tab through the fields: each one the browser scrolls to must end up above the bar.
      await page.getByRole('textbox', { name: 'Dashboard title' }).focus();
      for (let step = 0; step < 25; step++) {
        await page.keyboard.press('Tab');
        const covered = await page.evaluate(() => {
          const focused = document.activeElement;
          const bar = document.querySelector('app-save-bar');
          if (!focused || !bar || bar.contains(focused)) return null;
          const box = focused.getBoundingClientRect();
          return box.bottom > bar.getBoundingClientRect().top + 1 ? focused.outerHTML : null;
        });
        expect(covered).toBeNull();
      }
    });
  }

  test('the save bar ends where the sidebar does, stuck and at the end of the page', async ({
    dashboard,
  }) => {
    await dashboard.open({ route: '/configure', layout: 'vertical', ...WIDE });
    const page = dashboard.page;
    // Both sit 20 px above the edge; a fractional page height moves them together by under a pixel.
    const gaps = () =>
      page.evaluate(() => {
        const [rail, bar] = ['app-rail aside', 'app-save-bar > div'].map(
          (selector) =>
            innerHeight - document.querySelector(selector)!.getBoundingClientRect().bottom,
        );
        return { aligned: Math.abs(rail - bar) < 1, margin: Math.abs(rail - 20) < 1.5 };
      });
    const expected = { aligned: true, margin: true };

    expect(await gaps()).toEqual(expected);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(gaps).toEqual(expected);
  });

  test('the Default theme control changes the draft, not the page', async ({ dashboard }) => {
    await dashboard.open({ route: '/configure', layout: 'horizontal', ...WIDE });
    const page = dashboard.page;

    await page.getByRole('button', { name: /\d+ themes$/ }).click();
    await page.getByRole('radio', { name: /^Light/ }).check({ force: true });

    await expect(page.getByRole('radio', { name: /^Light/ })).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});
