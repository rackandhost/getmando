import { expect, test } from './fixtures';

/**
 * Screenshots of the states most often broken by CSS. They are compared with baselines generated in
 * CI's environment (`npm run test:e2e:update` through the "Visual baselines" workflow): another
 * machine renders fonts and edges differently, so a baseline made on a laptop is never committed.
 */
const STATES = [
  {
    name: 'dashboard-horizontal-dark-1440',
    route: '/',
    layout: 'horizontal',
    theme: 'dark',
    width: 1440,
    height: 900,
  },
  {
    name: 'dashboard-horizontal-light-390',
    route: '/',
    layout: 'horizontal',
    theme: 'light',
    width: 390,
    height: 844,
  },
  {
    name: 'dashboard-vertical-catppuccin-mocha-1440',
    route: '/',
    layout: 'vertical',
    theme: 'catppuccin-mocha',
    width: 1440,
    height: 900,
  },
  {
    name: 'dashboard-vertical-dark-390',
    route: '/',
    layout: 'vertical',
    theme: 'dark',
    width: 390,
    height: 844,
  },
  {
    name: 'configurator-horizontal-dark-1440',
    route: '/configure',
    layout: 'horizontal',
    theme: 'dark',
    width: 1440,
    height: 900,
  },
  {
    name: 'configurator-vertical-light-390',
    route: '/configure',
    layout: 'vertical',
    theme: 'light',
    width: 390,
    height: 844,
  },
] as const;

for (const { name, route, layout, theme, width, height } of STATES) {
  test(`looks as before: ${name} @visual`, async ({ dashboard }) => {
    await dashboard.open({ route, layout, theme, width, height });

    await expect(dashboard.page).toHaveScreenshot(`${name}.png`, {
      animations: 'disabled',
      caret: 'hide',
      maxDiffPixelRatio: 0.002,
    });
  });
}
