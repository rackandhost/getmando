import { expect, test } from './fixtures';

/** The example's applications, repeated under new ids until the page scrolls well past the dock. */
function withApplications(count: number) {
  return (config: Record<string, unknown>) => {
    const applications = config['applications'] as Record<string, unknown>[];
    config['applications'] = Array.from({ length: count }, (_, index) => ({
      ...applications[index % applications.length],
      id: `app-${index}`,
      name: `App ${index}`,
    }));
  };
}

/**
 * Resolves true once the dock's state has not changed for `quietFrames` frames, false when it is
 * still changing after `limitMs`: a dock that keeps flipping never settles.
 */
async function dockSettles(page: import('@playwright/test').Page, limitMs = 4000) {
  return page.evaluate(
    (limit) =>
      new Promise<boolean>((resolve) => {
        const read = () =>
          [...document.querySelectorAll('[data-dock]')]
            .filter((el) => (el as HTMLElement).offsetParent !== null)
            .map((el) => el.getAttribute('data-dock'))
            .join('+');
        const quietFrames = 30;
        const end = performance.now() + limit;
        let last = read();
        let quiet = 0;
        const tick = () => {
          const now = read();
          quiet = now === last ? quiet + 1 : 0;
          last = now;
          if (quiet >= quietFrames) resolve(true);
          else if (performance.now() > end) resolve(false);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    limitMs,
  );
}

/** Every change of every `data-dock` value over `ms`, sampled on animation frames. */
async function observeDock(page: import('@playwright/test').Page, ms: number) {
  return page.evaluate(
    (duration) =>
      new Promise<string[]>((resolve) => {
        const read = () =>
          [...document.querySelectorAll('[data-dock]')]
            .filter((el) => (el as HTMLElement).offsetParent !== null)
            .map((el) => el.getAttribute('data-dock'))
            .join('+');
        const seen = [read()];
        const end = performance.now() + duration;
        const tick = () => {
          const now = read();
          if (now !== seen[seen.length - 1]) seen.push(now);
          if (performance.now() < end) requestAnimationFrame(tick);
          else resolve(seen);
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

// The desktop dock compacts into a band while scrolling; the phone dock keeps its height (its
// compact delta is 0), so it only has to hold still.
for (const viewport of [
  { width: 1440, height: 900, compacts: true },
  { width: 390, height: 844, compacts: false },
]) {
  test.describe(`sticky dock at ${viewport.width} px`, () => {
    test(`${viewport.compacts ? 'compacts' : 'keeps its height'} on a long page and then holds still`, async ({
      dashboard,
    }) => {
      await dashboard.open({
        layout: 'horizontal',
        theme: 'dark',
        width: viewport.width,
        height: viewport.height,
        override: withApplications(60),
      });
      await expect(dashboard.page.locator('[data-dock]:visible').first()).not.toHaveAttribute(
        'data-dock',
        'scrolled',
      );

      await dashboard.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      if (viewport.compacts) {
        await expect(dashboard.page.locator('[data-dock]:visible').first()).toHaveAttribute(
          'data-dock',
          'scrolled',
        );
      }

      // The dock settles and then nothing moves: it must not flip back and forth by itself.
      expect(await dockSettles(dashboard.page)).toBe(true);
      expect(await observeDock(dashboard.page, 1500)).toHaveLength(1);
    });

    test('does not compact when the page is too short to keep scrolling, and holds still', async ({
      dashboard,
    }) => {
      await dashboard.open({
        layout: 'horizontal',
        theme: 'dark',
        width: viewport.width,
        height: viewport.height,
        override: withApplications(2),
      });

      await dashboard.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

      expect(await dockSettles(dashboard.page)).toBe(true);
      const states = await observeDock(dashboard.page, 1500);
      expect(states).toHaveLength(1);
      expect(states[0]).not.toContain('scrolled');
    });
  });
}
