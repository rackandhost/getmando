import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { attachments, buildReport, loadInputs, MARKER } from './ci-report.mjs';

const ENVIRONMENT = {
  NEEDS: JSON.stringify({
    test: { result: 'success' },
    browser: { result: 'failure' },
    docker: { result: 'success' },
    gitleaks: { result: 'success' },
  }),
  GITHUB_REPOSITORY: 'owner/repo',
  GITHUB_RUN_ID: '123',
  HEAD_SHA: 'a'.repeat(40),
};

let directory;

function write(relative, content) {
  const file = path.join(directory, relative);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
}

const summary = (pct) => ({
  total: Object.fromEntries(
    ['statements', 'branches', 'functions', 'lines'].map((metric) => [metric, { pct }]),
  ),
});

beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), 'ci-report-'));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

describe('a report with every input missing', () => {
  it('says "not run" for each result and never shows a pass for them', () => {
    const report = buildReport(loadInputs(directory, {}), { withImages: true });

    expect(report).toContain(MARKER);
    expect(report.match(/not run/g)).toHaveLength(13);
    expect(report).not.toContain('✅');
  });
});

describe('a report with the results present', () => {
  beforeEach(() => {
    write('coverage-report/unit-results.json', {
      numTotalTests: 10,
      numPassedTests: 10,
      numFailedTests: 0,
    });
    write('coverage-report/getmando/coverage-summary.json', summary(95.5));
    write('server-coverage-report/coverage-summary.json', summary(70));
    write('playwright-report/test-results/results.json', {
      stats: { expected: 97, unexpected: 1, flaky: 0, skipped: 0 },
    });
    for (const score of [0.88, 0.57, 0.88]) {
      write(`lighthouse-reports/mobile/${score}.report.json`, {
        categories: {
          performance: { score },
          accessibility: { score: 1 },
          'best-practices': { score: 1 },
        },
      });
    }
  });

  it('shows counts, coverage against the thresholds and the median Lighthouse run', () => {
    const report = buildReport(loadInputs(directory, ENVIRONMENT), { withImages: true });

    expect(report).toContain('| Unit tests | ✅ 10/10 passed | 0 failed |');
    expect(report).toContain('| Browser tests | ❌ 97 passed | 1 failed, 0 flaky, 0 skipped |');
    expect(report).toContain('| App | ✅ 95.50% (≥90%)');
    expect(report).toContain('| Sidecar | ❌ 70.00% (≥88%)');
    expect(report).toContain('performance 88 (≥50)');
    expect(report).toContain(
      '| Browser tests, screenshots, Lighthouse, verification | ❌ failed |',
    );
    expect(report).toContain(
      '[workflow run and artifacts](https://github.com/owner/repo/actions/runs/123)',
    );
  });
});

describe('screenshots', () => {
  beforeEach(() => {
    write('pr-screenshots/current/dashboard-dark.png', 'png');
    write('pr-screenshots/current/configurator-light.png', 'png');
    write('pr-screenshots/failed/dashboard-dark-actual.png', 'png');
    write('pr-screenshots/failed/dashboard-dark-diff.png', 'png');
  });

  it('shows a failed comparison as its current render and its diff, and passing ones as baselines', () => {
    const inputs = loadInputs(directory, ENVIRONMENT);
    const report = buildReport(inputs, { withImages: true });

    expect(report).toContain('1 of 2 differ from their baseline: `dashboard-dark`');
    expect(report).toContain(
      '![dashboard-dark, difference](./pr-screenshots/failed/dashboard-dark-diff.png)',
    );
    expect(report).toContain(
      '![configurator-light](./pr-screenshots/current/configurator-light.png)',
    );
    expect(attachments(inputs)).toEqual([
      'pr-screenshots/failed/dashboard-dark-actual.png',
      'pr-screenshots/failed/dashboard-dark-diff.png',
      'pr-screenshots/current/configurator-light.png',
    ]);
  });

  it('names the failures but embeds no image in the text version', () => {
    const report = buildReport(loadInputs(directory, ENVIRONMENT), { withImages: false });

    expect(report).toContain('`dashboard-dark`');
    expect(report).toContain('Images are not shown here');
    expect(report).not.toContain('![');
  });
});

describe('verification scenarios', () => {
  beforeEach(() => {
    write('verify-evidence/dashboard/report.json', { result: 'passed', durationMs: 2100 });
    write('verify-evidence/dashboard/dashboard-01-apps.png', 'png');
    write('verify-evidence/dashboard/dashboard-02-media.png', 'png');
    write('verify-evidence/search/report.json', {
      result: 'failed',
      error: '\u001b[31mexpect(locator).toBeVisible() failed\u001b[39m',
      consoleErrors: ['Failed to load resource'],
    });
    write('verify-evidence/search/search-01-results.png', 'png');
    write('verify-evidence/search/search-02-failure.png', 'png');
    mkdirSync(path.join(directory, 'verify-evidence/theme'));
    mkdirSync(path.join(directory, 'verify-evidence/_logs-1'));
  });

  it('counts a scenario that never ran against the total and shows failures first', () => {
    const inputs = loadInputs(directory, ENVIRONMENT);
    const report = buildReport(inputs, { withImages: true });

    expect(report).toContain(
      '| Running app verification | ❌ 1/3 scenarios passed | 1 failed, 1 not run |',
    );
    expect(report).toContain('```text\nexpect(locator).toBeVisible() failed\n```');
    expect(report).toContain('Failed to load resource');
    expect(report.indexOf('❌ search')).toBeLessThan(report.indexOf('➖ theme (not run)'));
    expect(report.indexOf('➖ theme')).toBeLessThan(report.indexOf('✅ dashboard (2 s)'));
    // The failure screenshot of a failed scenario, the last one of a passed one.
    expect(attachments(inputs)).toEqual([
      'verify-evidence/search/search-02-failure.png',
      'verify-evidence/dashboard/dashboard-02-media.png',
    ]);
  });

  it('keeps the failure messages but no image in the text version', () => {
    const report = buildReport(loadInputs(directory, ENVIRONMENT), { withImages: false });

    expect(report).toContain('toBeVisible() failed');
    expect(report).not.toContain('![');
  });

  it('keeps a failure message inside its code block', () => {
    write('verify-evidence/search/report.json', {
      result: 'failed',
      error: '```\n[click](https://evil.example) @someone\n```\u202e',
    });
    const report = buildReport(loadInputs(directory, ENVIRONMENT), { withImages: true });

    expect(report).toContain("```text\n'''\n[click](https://evil.example) @someone\n'''\n```");
    expect(report).not.toContain('\u202e');
  });

  it('does not take a result it does not know as a pass', () => {
    write('verify-evidence/dashboard/report.json', { result: 'PASSED![x](https://evil.example)' });
    const report = buildReport(loadInputs(directory, ENVIRONMENT), { withImages: true });

    expect(report).toContain('➖ dashboard (not run)');
    expect(report).not.toContain('evil');
  });
});

describe('artifacts written by a hostile pull request', () => {
  it('never copies text from them into the comment', () => {
    write('coverage-report/unit-results.json', {
      numTotalTests: '[click](https://evil.example)',
      numPassedTests: 1,
      numFailedTests: 0,
    });
    write(
      'coverage-report/getmando/coverage-summary.json',
      summary('100% [x](https://evil.example)'),
    );
    write('pr-screenshots/current/x.png)![y](https://evil.example/y.png', 'png');
    write('pr-screenshots/current/ok.png', 'png');
    const report = buildReport(
      loadInputs(directory, {
        ...ENVIRONMENT,
        NEEDS: JSON.stringify({ test: { result: 'success\n[click](https://evil.example)' } }),
        GITHUB_RUN_ID: '1/../../evil',
        HEAD_SHA: 'not-a-sha',
      }),
      { withImages: true },
    );

    expect(report).not.toContain('evil');
    expect(report).toContain('| Unit tests | ➖ not run |');
    expect(report).toContain('![ok](./pr-screenshots/current/ok.png)');
  });

  it('ignores a directory or a symlink named like a screenshot', () => {
    write('pr-screenshots/current/real.png', 'png');
    mkdirSync(path.join(directory, 'pr-screenshots/current/folder.png'));
    symlinkSync('/etc/passwd', path.join(directory, 'pr-screenshots/current/link.png'));
    const inputs = loadInputs(directory, ENVIRONMENT);

    expect(attachments(inputs)).toEqual(['pr-screenshots/current/real.png']);
  });
});
