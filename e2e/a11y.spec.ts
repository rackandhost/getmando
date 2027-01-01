import AxeBuilder from '@axe-core/playwright';

import { expect, test } from './fixtures';
import { LAYOUTS, ROUTES, THEME_IDS, VIEWPORTS } from './states';

/** `demo-reset` opens the app as the public demo, with its notice asking to confirm the reset. */
type Overlay = 'none' | 'search' | 'theme-picker' | 'demo-reset';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'];

const cases = ROUTES.flatMap((route) =>
  LAYOUTS.flatMap((layout) =>
    THEME_IDS.flatMap((theme) =>
      VIEWPORTS.flatMap((viewport) =>
        // The overlays belong to the dashboard; the configurator has its own, other controls.
        (route === '/'
          ? (['none', 'search', 'theme-picker', 'demo-reset'] as Overlay[])
          : (['none', 'demo-reset'] as Overlay[])
        ).map((overlay) => ({ route, layout, theme, viewport, overlay })),
      ),
    ),
  ),
);

for (const { route, layout, theme, viewport, overlay } of cases) {
  const state = `${route} / ${layout} / ${theme} / ${viewport.width} / ${overlay}`;

  test(`has no accessibility violations: ${state}`, async ({ dashboard }) => {
    const { width, height } = viewport;
    const demo = overlay === 'demo-reset';
    await dashboard.open({ route, layout, theme, width, height, demo });

    if (demo) await dashboard.page.getByRole('button', { name: 'Reset demo' }).click();

    if (overlay === 'search') {
      await dashboard.page.keyboard.press('/');
      await expect(dashboard.page.getByRole('dialog', { name: 'Search' })).toBeVisible();
    }
    if (overlay === 'theme-picker') {
      await dashboard.page
        .getByRole('button', { name: /^Change theme/ })
        .locator('visible=true')
        .first()
        .click();
      await expect(dashboard.page.getByRole('dialog', { name: 'Choose a theme' })).toBeVisible();
    }

    // As shipped: every rule except colour contrast, which axe cannot compute over a gradient or an
    // image (it reports `incomplete` for every text on the page).
    const shipped = await new AxeBuilder({ page: dashboard.page })
      .withTags(AXE_TAGS)
      .disableRules(['color-contrast'])
      .analyze();

    // Colour contrast over a solid backdrop: background images and gradients are removed so axe can
    // blend the translucent surfaces of the design over the theme's own colour. Text over a real
    // image is not covered (the glass recipes keep an opaque floor under it, see design-system). The
    // configurator's save bar is put in flow: stuck, it lies over text that axe then cannot judge.
    await dashboard.page.addStyleTag({
      content:
        '*, *::before, *::after { background-image: none !important; }' +
        'app-save-bar { position: static !important; }',
    });
    const contrast = await new AxeBuilder({ page: dashboard.page })
      .withRules(['color-contrast'])
      .analyze();

    // Texts axe still cannot judge are listed by reason, so an unverifiable text never passes
    // unnoticed. Tolerated: emoji outside the Basic Multilingual Plane (`nonBmp`), and the chips of
    // the horizontally scrolling bars (categories, configurator sections), whose items axe reports as
    // `elmPartiallyObscured` because the bar scrolls under its edge fade. Their colours are the same
    // tokens checked everywhere else.
    const unjudged = contrast.incomplete.flatMap((result) =>
      result.nodes
        .filter((node) => {
          const reasons = node.any.map((check) => check.data?.messageKey);
          const target = node.target.join(' ');
          return !(
            reasons.every((reason) => reason === 'nonBmp') ||
            (reasons.every((reason) => reason === 'elmPartiallyObscured') &&
              /data-chip|#section-|configure#section-/.test(target))
          );
        })
        .map((node) => node.target.join(' ')),
    );

    expect(
      [...shipped.violations, ...contrast.violations].map((violation) => ({
        rule: violation.id,
        targets: violation.nodes.map((node) => node.target.join(' ')),
      })),
      state,
    ).toEqual([]);
    expect(unjudged, `${state}: colour contrast axe could not judge`).toEqual([]);
  });
}
