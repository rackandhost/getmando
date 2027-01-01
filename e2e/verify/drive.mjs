// Runs one scenario headless against the instance verify-mando.sh launched and records the proof:
// screenshots, ARIA snapshots, report.json and a Playwright trace. Exits 1 on a failed assertion,
// an uncaught page error, a request to an unexpected origin, or a console error the scenario did not
// announce with `run.expectConsoleError` (or announced and never saw).
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { chromium, expect } from '@playwright/test';
import { load } from 'js-yaml';

const scenario = path.resolve(process.argv[2]);
const name = path.basename(scenario, '.mjs');
const {
  VERIFY_URL,
  VERIFY_CONFIG,
  VERIFY_TOKEN,
  VERIFY_EVIDENCE: evidence,
  PLAYWRIGHT_CHROMIUM_PATH,
} = process.env;
await mkdir(evidence, { recursive: true });
const started = Date.now();

const report = {
  scenario: name,
  url: VERIFY_URL,
  result: 'passed',
  shots: [],
  requests: [],
  consoleErrors: [],
  pageErrors: [],
  unexpectedOrigins: [],
};

const browser = await chromium.launch({ executablePath: PLAYWRIGHT_CHROMIUM_PATH });
const context = await browser.newContext({
  baseURL: VERIFY_URL,
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
  colorScheme: 'dark',
  permissions: ['clipboard-read', 'clipboard-write'],
});
await context.tracing.start({ screenshots: true, snapshots: true });

// Same boundary as e2e/fixtures.ts: the icon CDN is answered locally, nothing else may leave.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGPo6p/5HwAGCwKyQm/xQQAAAABJRU5ErkJggg==',
  'base64',
);
await context.route(
  (url) => url.protocol.startsWith('http') && url.origin !== VERIFY_URL,
  (route) => {
    const url = route.request().url();
    if (url.startsWith('https://cdn.jsdelivr.net/')) {
      return route.fulfill({ contentType: 'image/png', body: PIXEL });
    }
    report.unexpectedOrigins.push(url);
    return route.abort();
  },
);
context.on('response', (response) => {
  const { pathname } = new URL(response.url());
  if (pathname.startsWith('/api/') || pathname.startsWith('/config/')) {
    report.requests.push(`${response.request().method()} ${pathname} ${response.status()}`);
  }
});

const page = await context.newPage();
page.on('pageerror', (error) => report.pageErrors.push(error.message));
// Errors a scenario provokes on purpose. Matched against the text and the URL it came from.
const expected = [];
page.on('console', (message) => {
  if (message.type() !== 'error') return;
  const source = `${message.text()} ${message.location().url}`;
  const match = expected.find(({ pattern }) => pattern.test(source));
  if (match) match.seen = true;
  else report.consoleErrors.push(message.text());
});

// The scenario is in the file name so that no two screenshots of a run share one.
async function shot(label) {
  const file = `${name}-${String(report.shots.length + 1).padStart(2, '0')}-${label}`;
  await page.screenshot({ path: path.join(evidence, `${file}.png`) });
  await writeFile(
    path.join(evidence, `${file}.aria.yaml`),
    await page.locator('body').ariaSnapshot(),
  );
  report.shots.push(file);
}

const run = {
  url: VERIFY_URL,
  token: VERIFY_TOKEN,
  evidence,
  configPath: VERIFY_CONFIG,
  expectConsoleError: (pattern) => expected.push({ pattern, seen: false }),
  readConfig: async () => load(await readFile(VERIFY_CONFIG, 'utf8')),
  readBackups: async () => {
    const directory = path.join(path.dirname(VERIFY_CONFIG), 'backups');
    const names = await readdir(directory).catch(() => []);
    const contents = await Promise.all(
      names.map((file) =>
        // The app may delete a backup between the listing and this read.
        readFile(path.join(directory, file), 'utf8').catch((error) => {
          if (error.code === 'ENOENT') return null;
          throw error;
        }),
      ),
    );
    return contents.filter((content) => content !== null).map((content) => load(content));
  },
};

try {
  const { default: drive } = await import(pathToFileURL(scenario));
  await drive({ page, context, expect, shot, run });
  if (report.pageErrors.length) throw new Error(`page errors: ${report.pageErrors.join('; ')}`);
  if (report.consoleErrors.length) {
    throw new Error(`unexpected console errors: ${report.consoleErrors.join('; ')}`);
  }
  const missing = expected.filter(({ seen }) => !seen).map(({ pattern }) => String(pattern));
  if (missing.length) throw new Error(`expected console errors not seen: ${missing.join(', ')}`);
  if (report.unexpectedOrigins.length) {
    throw new Error(`unexpected origins: ${report.unexpectedOrigins.join(', ')}`);
  }
} catch (error) {
  report.result = 'failed';
  report.error = error.message;
  await shot('failure').catch(() => {});
  process.exitCode = 1;
} finally {
  await context.tracing.stop({ path: path.join(evidence, 'trace.zip') });
  await browser.close();
  report.durationMs = Date.now() - started;
  await writeFile(path.join(evidence, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
}

console.log(`${report.result.toUpperCase()} ${name}.mjs -> ${evidence}`);
if (report.error) console.log(report.error);
