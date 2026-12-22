// Builds the pull request comment of the `report` job in .github/workflows/test.yml from the
// artifacts the other jobs uploaded.
//
// The artifacts are written by code of the pull request (a bumped dependency runs inside the test
// jobs), so nothing from them is pasted into the comment as it is: every number is checked to be
// finite, every file name to be a known png name, every job result to be one of the four GitHub
// values. The one free text, the failure messages of the verification scenarios, is shown only
// inside a code block, without the backticks or control characters that could end it.
// A missing or malformed input is reported as "not run", never as a pass.
//
//   node scripts/ci-report.mjs <artifacts directory>
//
// writes report.md (with the screenshots as local image references that `gh pr comment --attach`
// uploads), report-text.md (the same without images) and attachments.txt (the files to attach).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

export const MARKER = '<!-- ci-report -->';

// Shown next to the figures. The gates themselves are the thresholds in angular.json,
// server/vitest.config.ts and lighthouserc.*.json; keep these in step with them.
const COVERAGE_THRESHOLDS = {
  app: { statements: 90, branches: 85, functions: 90, lines: 90 },
  server: { statements: 88, branches: 80, functions: 78, lines: 88 },
};
const LIGHTHOUSE_THRESHOLDS = {
  desktop: { performance: 70, accessibility: 100, bestPractices: 100 },
  mobile: { performance: 50, accessibility: 100, bestPractices: 100 },
};

const RESULTS = new Set(['success', 'failure', 'cancelled', 'skipped']);
const JOBS = [
  ['test', 'Unit tests, lint, build, sidecar'],
  ['browser', 'Browser tests, screenshots, Lighthouse, verification'],
  ['docker', 'Container build and start'],
  ['gitleaks', 'Secret scan'],
];
// `gh pr comment` attaches at most 50 files; the failed ones take two each.
const MAX_IMAGES = 24;
const IMAGE_NAME = /^[a-z0-9][a-z0-9-]*\.png$/;
const SCENARIO_NAME = /^[a-z0-9][a-z0-9-]*$/;
const MAX_SCENARIOS = 20;
// Per failure message and per list of messages: GitHub rejects a comment over 65 536 characters.
const MAX_MESSAGE_LINES = 25;
const MAX_MESSAGE_LENGTH = 1500;
const MAX_MESSAGES = 5;

const finite = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const count = (value) => {
  const number = finite(value);
  return number !== null && Number.isInteger(number) && number >= 0 ? number : null;
};

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function pngNames(directory) {
  if (!existsSync(directory)) return [];
  // Regular files only (a symlink or a directory named like an image is skipped), at most as many as
  // `gh pr comment` can attach.
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && IMAGE_NAME.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .slice(0, MAX_IMAGES);
}

// vitest's json reporter: { numTotalTests, numPassedTests, numFailedTests }
function parseUnit(raw) {
  const total = count(raw?.numTotalTests);
  const passed = count(raw?.numPassedTests);
  const failed = count(raw?.numFailedTests);
  return total === null || passed === null || failed === null ? null : { total, passed, failed };
}

// istanbul/v8 json-summary: { total: { statements: { pct }, ... } }
function parseCoverage(raw) {
  const result = {};
  for (const metric of ['statements', 'branches', 'functions', 'lines']) {
    const pct = finite(raw?.total?.[metric]?.pct);
    if (pct === null) return null;
    result[metric] = pct;
  }
  return result;
}

// Playwright's json reporter: { stats: { expected, unexpected, flaky, skipped } }
function parseE2e(raw) {
  const expected = count(raw?.stats?.expected);
  const unexpected = count(raw?.stats?.unexpected);
  const flaky = count(raw?.stats?.flaky);
  const skipped = count(raw?.stats?.skipped);
  return [expected, unexpected, flaky, skipped].includes(null)
    ? null
    : { expected, unexpected, flaky, skipped };
}

// Median of the runs of one form factor, in points out of 100.
function parseLighthouse(directory) {
  if (!existsSync(directory)) return null;
  const scores = { performance: [], accessibility: [], bestPractices: [] };
  for (const name of readdirSync(directory).filter((file) => file.endsWith('.report.json'))) {
    const categories = readJson(path.join(directory, name))?.categories;
    const values = [
      finite(categories?.performance?.score),
      finite(categories?.accessibility?.score),
      finite(categories?.['best-practices']?.score),
    ];
    if (values.includes(null)) return null;
    scores.performance.push(values[0]);
    scores.accessibility.push(values[1]);
    scores.bestPractices.push(values[2]);
  }
  if (scores.performance.length === 0) return null;
  return Object.fromEntries(
    Object.entries(scores).map(([key, list]) => [key, Math.round(median(list) * 100)]),
  );
}

function parseScreenshots(directory) {
  const names = pngNames(path.join(directory, 'current'));
  if (names.length === 0) return null;
  const failed = new Set(pngNames(path.join(directory, 'failed')));
  return names.map((file) => {
    const name = file.slice(0, -'.png'.length);
    const actual = `${name}-actual.png`;
    const diff = `${name}-diff.png`;
    return failed.has(diff) && failed.has(actual)
      ? { name, status: 'failed', actual, diff }
      : { name, status: 'passed', current: file };
  });
}

// Text that is safe between the fences of a code block, or null. `\p{C}` covers the control and
// format characters (bidirectional overrides included); newlines are kept.
function inert(value) {
  if (typeof value !== 'string') return null;
  const text = stripVTControlCharacters(value)
    .replace(/[^\P{C}\n]/gu, '')
    .replaceAll('`', "'")
    .split('\n')
    .slice(0, MAX_MESSAGE_LINES)
    .join('\n')
    .slice(0, MAX_MESSAGE_LENGTH)
    .trim();
  return text || null;
}

const inertList = (value) =>
  (Array.isArray(value) ? value : []).map(inert).filter(Boolean).slice(0, MAX_MESSAGES);

// The evidence of `e2e/verify/verify-mando.sh all`: one folder per scenario, empty if it never ran,
// with the report.json and screenshots of drive.mjs.
function parseVerify(directory) {
  if (!existsSync(directory)) return null;
  const scenarios = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && SCENARIO_NAME.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .slice(0, MAX_SCENARIOS)
    .map((name) => {
      const folder = path.join(directory, name);
      const hasReport = readdirSync(folder, { withFileTypes: true }).some(
        (entry) => entry.isFile() && entry.name === 'report.json',
      );
      const raw = hasReport ? readJson(path.join(folder, 'report.json')) : null;
      const status = ['passed', 'failed'].includes(raw?.result) ? raw.result : 'not run';
      const images = pngNames(folder);
      const image =
        status === 'failed'
          ? images.find((file) => file.endsWith('-failure.png'))
          : images.filter((file) => !file.endsWith('-failure.png')).at(-1);
      const milliseconds = finite(raw?.durationMs);
      return {
        name,
        status,
        image: status === 'not run' ? null : (image ?? null),
        seconds: milliseconds === null ? null : Math.round(milliseconds / 1000),
        error: inert(raw?.error),
        pageErrors: inertList(raw?.pageErrors),
        unexpectedOrigins: inertList(raw?.unexpectedOrigins),
        consoleErrors: inertList(raw?.consoleErrors),
      };
    });
  return scenarios.length === 0 ? null : scenarios;
}

export function loadInputs(directory, environment) {
  const needs = {};
  const rawNeeds = (() => {
    try {
      return JSON.parse(environment.NEEDS ?? '{}');
    } catch {
      return {};
    }
  })();
  for (const [job] of JOBS) {
    const result = rawNeeds?.[job]?.result;
    needs[job] = RESULTS.has(result) ? result : null;
  }

  const repository = /^[\w.-]+\/[\w.-]+$/.test(environment.GITHUB_REPOSITORY ?? '')
    ? environment.GITHUB_REPOSITORY
    : null;
  const runId = /^\d+$/.test(environment.GITHUB_RUN_ID ?? '') ? environment.GITHUB_RUN_ID : null;
  const sha = /^[0-9a-f]{40}$/.test(environment.HEAD_SHA ?? '') ? environment.HEAD_SHA : null;

  return {
    needs,
    runUrl: repository && runId ? `https://github.com/${repository}/actions/runs/${runId}` : null,
    sha,
    unit: parseUnit(readJson(path.join(directory, 'coverage-report/unit-results.json'))),
    coverage: {
      app: parseCoverage(
        readJson(path.join(directory, 'coverage-report/getmando/coverage-summary.json')),
      ),
      server: parseCoverage(
        readJson(path.join(directory, 'server-coverage-report/coverage-summary.json')),
      ),
    },
    e2e: parseE2e(readJson(path.join(directory, 'playwright-report/test-results/results.json'))),
    lighthouse: {
      desktop: parseLighthouse(path.join(directory, 'lighthouse-reports/desktop')),
      mobile: parseLighthouse(path.join(directory, 'lighthouse-reports/mobile')),
    },
    screenshots: parseScreenshots(path.join(directory, 'pr-screenshots')),
    verify: parseVerify(path.join(directory, 'verify-evidence')),
  };
}

const ICON = { ok: '✅', bad: '❌', none: '➖' };
const NOT_RUN = `${ICON.none} not run`;

function jobRow([job, label], result) {
  if (result === 'success') return `| ${label} | ${ICON.ok} passed | |`;
  if (result === 'failure') return `| ${label} | ${ICON.bad} failed | |`;
  if (result === 'cancelled') return `| ${label} | ${ICON.none} cancelled | |`;
  if (result === 'skipped') return `| ${label} | ${ICON.none} skipped | |`;
  return `| ${label} | ${NOT_RUN} | \`${job}\` reported nothing |`;
}

function summaryTable(inputs) {
  const rows = ['| Check | Result | Detail |', '| --- | --- | --- |'];
  for (const entry of JOBS) rows.push(jobRow(entry, inputs.needs[entry[0]]));

  const { unit, e2e } = inputs;
  rows.push(
    unit
      ? `| Unit tests | ${unit.failed === 0 ? ICON.ok : ICON.bad} ${unit.passed}/${unit.total} passed | ${unit.failed} failed |`
      : `| Unit tests | ${NOT_RUN} | |`,
  );
  rows.push(
    e2e
      ? `| Browser tests | ${e2e.unexpected === 0 ? ICON.ok : ICON.bad} ${e2e.expected} passed | ${e2e.unexpected} failed, ${e2e.flaky} flaky, ${e2e.skipped} skipped |`
      : `| Browser tests | ${NOT_RUN} | |`,
  );

  if (inputs.verify) {
    const total = inputs.verify.length;
    const passed = inputs.verify.filter((scenario) => scenario.status === 'passed').length;
    const failed = inputs.verify.filter((scenario) => scenario.status === 'failed').length;
    rows.push(
      `| Running app verification | ${passed === total ? ICON.ok : ICON.bad} ${passed}/${total} scenarios passed | ${failed} failed, ${total - passed - failed} not run |`,
    );
  } else {
    rows.push(`| Running app verification | ${NOT_RUN} | |`);
  }

  for (const formFactor of ['desktop', 'mobile']) {
    const scores = inputs.lighthouse[formFactor];
    const limits = LIGHTHOUSE_THRESHOLDS[formFactor];
    if (!scores) {
      rows.push(`| Lighthouse ${formFactor} | ${NOT_RUN} | |`);
      continue;
    }
    const ok = Object.keys(limits).every((key) => scores[key] >= limits[key]);
    rows.push(
      `| Lighthouse ${formFactor} | ${ok ? ICON.ok : ICON.bad} | performance ${scores.performance} (≥${limits.performance}), accessibility ${scores.accessibility}, best practices ${scores.bestPractices} |`,
    );
  }
  return rows.join('\n');
}

function coverageTable(inputs) {
  const rows = [
    '| Coverage | Statements | Branches | Functions | Lines |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const [key, label] of [
    ['app', 'App'],
    ['server', 'Sidecar'],
  ]) {
    const values = inputs.coverage[key];
    if (!values) {
      rows.push(`| ${label} | ${NOT_RUN} | | | |`);
      continue;
    }
    const cells = Object.entries(COVERAGE_THRESHOLDS[key]).map(([metric, limit]) => {
      const value = values[metric];
      return `${value >= limit ? ICON.ok : ICON.bad} ${value.toFixed(2)}% (≥${limit}%)`;
    });
    rows.push(`| ${label} | ${cells.join(' | ')} |`);
  }
  return rows.join('\n');
}

function screenshotSection(inputs, withImages) {
  const shots = inputs.screenshots;
  if (!shots) return `### Screenshots\n\n${NOT_RUN}`;
  const failed = shots.filter((shot) => shot.status === 'failed');
  const lines = [
    '### Screenshots',
    '',
    failed.length === 0
      ? `${ICON.ok} All ${shots.length} match their baselines.`
      : `${ICON.bad} ${failed.length} of ${shots.length} differ from their baseline: ${failed.map((shot) => `\`${shot.name}\``).join(', ')}.`,
  ];
  if (!withImages) {
    lines.push(
      '',
      '_Images are not shown here; they are in the `pr-screenshots` and `playwright-report` artifacts of the run._',
    );
    return lines.join('\n');
  }
  for (const shot of inDisplayOrder(shots)) {
    lines.push(
      '',
      `<details${shot.status === 'failed' ? ' open' : ''}>`,
      `<summary>${shot.status === 'failed' ? ICON.bad : ICON.ok} ${shot.name}</summary>`,
      '',
    );
    if (shot.status === 'failed') {
      lines.push(
        `![${shot.name}, current render](./pr-screenshots/failed/${shot.actual})`,
        '',
        `![${shot.name}, difference](./pr-screenshots/failed/${shot.diff})`,
      );
    } else {
      lines.push(`![${shot.name}](./pr-screenshots/current/${shot.current})`);
    }
    lines.push('', '</details>');
  }
  return lines.join('\n');
}

function messageBlock(title, messages) {
  return messages.length === 0 ? [] : ['', `${title}:`, '', '```text', ...messages, '```'];
}

function verificationSection(inputs, withImages) {
  const heading = '### Running app verification';
  if (!inputs.verify) return `${heading}\n\n${NOT_RUN}`;
  const lines = [
    heading,
    '',
    'Production build and real sidecar, driven as a user would. Traces, ARIA snapshots and the saved `dashboard.yaml` are in the `verify-evidence` artifact of the run (`npx playwright show-trace trace.zip`).',
  ];
  for (const scenario of inDisplayOrder(inputs.verify)) {
    const { name, status, seconds, image, consoleErrors } = scenario;
    const icon = { passed: ICON.ok, failed: ICON.bad, 'not run': ICON.none }[status];
    const notes = [
      status === 'not run' ? 'not run' : null,
      seconds === null ? null : `${seconds} s`,
      consoleErrors.length === 0 ? null : `${consoleErrors.length} console error(s)`,
    ].filter(Boolean);
    lines.push(
      '',
      `<details${status === 'failed' ? ' open' : ''}>`,
      `<summary>${icon} ${name}${notes.length > 0 ? ` (${notes.join(', ')})` : ''}</summary>`,
      ...messageBlock('Failure', scenario.error ? [scenario.error] : []),
      ...messageBlock('Page errors', scenario.pageErrors),
      ...messageBlock('Requests to other origins', scenario.unexpectedOrigins),
      ...messageBlock('Console errors', consoleErrors),
    );
    if (withImages && image) lines.push('', `![${name}](./verify-evidence/${name}/${image})`);
    lines.push('', '</details>');
  }
  return lines.join('\n');
}

// Failures first, then what did not run: the order the comment shows things in.
function inDisplayOrder(items) {
  return ['failed', 'not run', 'passed'].flatMap((status) =>
    items.filter((item) => item.status === status),
  );
}

export function attachments(inputs) {
  const screenshots = inDisplayOrder(inputs.screenshots ?? []).flatMap((shot) =>
    shot.status === 'failed'
      ? [`pr-screenshots/failed/${shot.actual}`, `pr-screenshots/failed/${shot.diff}`]
      : [`pr-screenshots/current/${shot.current}`],
  );
  const verification = inDisplayOrder(inputs.verify ?? [])
    .filter((scenario) => scenario.image)
    .map((scenario) => `verify-evidence/${scenario.name}/${scenario.image}`);
  return [...screenshots, ...verification];
}

export function buildReport(inputs, { withImages }) {
  const footer = [
    inputs.sha ? `Commit \`${inputs.sha.slice(0, 7)}\`` : null,
    inputs.runUrl ? `[workflow run and artifacts](${inputs.runUrl})` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return [
    MARKER,
    '## CI report',
    '',
    summaryTable(inputs),
    '',
    coverageTable(inputs),
    '',
    verificationSection(inputs, withImages),
    '',
    screenshotSection(inputs, withImages),
    '',
    footer,
    '',
  ].join('\n');
}

function main() {
  const directory = process.argv[2];
  if (!directory) throw new Error('usage: node scripts/ci-report.mjs <artifacts directory>');
  const inputs = loadInputs(directory, process.env);
  writeFileSync(path.join(directory, 'report.md'), buildReport(inputs, { withImages: true }));
  writeFileSync(path.join(directory, 'report-text.md'), buildReport(inputs, { withImages: false }));
  writeFileSync(path.join(directory, 'attachments.txt'), `${attachments(inputs).join('\n')}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
