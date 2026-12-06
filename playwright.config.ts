import { defineConfig, devices } from '@playwright/test';

const PORT = 4300;

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  // One folder of baselines, named after the test, with no platform or browser in the name: they are
  // generated in CI's Linux environment only.
  snapshotPathTemplate: 'e2e/__screenshots__/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  // The json file feeds the pull request comment (scripts/ci-report.mjs).
  reporter: [
    [process.env['CI'] ? 'github' : 'list'],
    ['html', { open: 'never' }],
    ['json', { outputFile: 'test-results/results.json' }],
  ],
  use: {
    baseURL: `http://localhost:${PORT}`,
    reducedMotion: 'reduce',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Lets a machine without Playwright's browser use its own Chromium (PLAYWRIGHT_CHROMIUM_PATH).
        launchOptions: { executablePath: process.env['PLAYWRIGHT_CHROMIUM_PATH'] || undefined },
      },
    },
  ],
  // Serves the production build, the one that ships. `npm run build` is run by the caller
  // (`npm run test:e2e` builds first), so a stale `dist/` is never tested by accident.
  webServer: {
    command: `node e2e/serve.mjs ${PORT}`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env['CI'],
    timeout: 30_000,
  },
});
