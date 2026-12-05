#!/usr/bin/env node
// Verifies .gitleaks.toml against generated fixtures: which lines gitleaks reports and which it
// leaves alone. Fixtures are written to a temporary directory at run time and every address and
// token is assembled from parts, so scanning this repository never trips on this file.
//
// Needs the gitleaks binary (PATH, or the GITLEAKS environment variable). Without it the script
// prints a skip message and exits 0, like verify-k8s.mjs; CI installs the binary first.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = path.join(REPO_ROOT, '.gitleaks.toml');
const GITLEAKS = process.env.GITLEAKS ?? 'gitleaks';

const ip = (...octets) => octets.join('.');

/** Lines that must be reported: [file, line of text]. */
const REPORTED = [
  ['10-8.txt', `host ${ip(10, 1, 2, 3)}`],
  ['172-16-12.txt', `host ${ip(172, 16, 16, 33)}`],
  ['172-16-12-upper.txt', `host ${ip(172, 31, 255, 255)}`],
  ['192-168-16.txt', `host ${ip(192, 168, 1, 10)}`],
  ['cgnat.txt', `host ${ip(100, 64, 0, 1)}`],
  ['cgnat-upper.txt', `host ${ip(100, 127, 255, 254)}`],
  ['link-local.txt', `host ${ip(169, 254, 1, 1)}`],
  ['sentence-end.txt', `Connect to ${ip(192, 168, 0, 5)}.`],
  ['url.txt', `url: http://${ip(192, 168, 1, 10)}:8006/path`],
  ['cidr.txt', `net ${ip(10, 0, 0, 0)}/24`],
  ['yaml.txt', `url: "${ip(172, 16, 16, 34)}:8006"`],
  ['token.txt', `token = ${['ghp', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('_')}`],
];

/** Lines that must be left alone. */
const IGNORED = [
  ['doc-1.txt', `host ${ip(192, 0, 2, 10)}`],
  ['doc-2.txt', `host ${ip(198, 51, 100, 7)}`],
  ['doc-3.txt', `host ${ip(203, 0, 113, 9)}`],
  ['loopback.txt', `host ${ip(127, 0, 0, 1)}`],
  ['any.txt', `host ${ip(0, 0, 0, 0)}`],
  ['public.txt', `host ${ip(11, 0, 0, 1)} and ${ip(8, 8, 8, 8)}`],
  ['semver.txt', 'release v2.1.1 and 1.2.3'],
  ['five-groups.txt', `number ${ip(1, 2, 3, 4, 5)} and ${ip(10, 0, 0, 1, 5)}`],
  ['octet-range.txt', `host ${ip(10, 0, 0, 256)}`],
  ['outside-172.txt', `hosts ${ip(172, 15, 0, 1)} ${ip(172, 32, 0, 1)}`],
  ['outside-cgnat.txt', `hosts ${ip(100, 63, 0, 1)} ${ip(100, 128, 0, 1)}`],
  ['hostname-prefix.txt', `name host.${ip(10, 0, 0, 1)}`],
];

/** Lockfiles are allow-listed by path: they hold hashes and versions, never addresses to protect. */
const IGNORED_BY_PATH = [['package-lock.json', `{"host": "${ip(10, 1, 2, 3)}"}`]];

function fail(message) {
  console.error(`verify:gitleaks failed: ${message}`);
  process.exit(1);
}

const probe = spawnSync(GITLEAKS, ['version'], { encoding: 'utf8' });
if (probe.error || probe.status !== 0) {
  console.log(
    'verify:gitleaks skipped: gitleaks is not installed (set GITLEAKS or add it to PATH).',
  );
  process.exit(0);
}

if (!existsSync(CONFIG)) fail('.gitleaks.toml is missing at the repository root.');

const workDir = mkdtempSync(path.join(tmpdir(), 'verify-gitleaks-'));
const fixtureDir = path.join(workDir, 'fixtures');
const reportPath = path.join(workDir, 'report.json');

try {
  mkdirSync(fixtureDir);
  for (const [name, line] of [...REPORTED, ...IGNORED, ...IGNORED_BY_PATH]) {
    writeFileSync(path.join(fixtureDir, name), `${line}\n`);
  }

  const run = spawnSync(
    GITLEAKS,
    [
      'dir',
      fixtureDir,
      '--config',
      CONFIG,
      '--no-banner',
      '--report-format',
      'json',
      '--report-path',
      reportPath,
    ],
    { encoding: 'utf8' },
  );

  if (run.status !== 0 && run.status !== 1) {
    fail(`gitleaks exited ${run.status}: ${run.stderr || run.stdout}`);
  }

  const findings = existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, 'utf8')) : [];
  const reportedFiles = new Set(findings.map((finding) => path.basename(finding.File)));

  const missed = REPORTED.map(([name]) => name).filter((name) => !reportedFiles.has(name));
  const falsePositives = [...IGNORED, ...IGNORED_BY_PATH]
    .map(([name]) => name)
    .filter((name) => reportedFiles.has(name));

  if (missed.length > 0 || falsePositives.length > 0) {
    fail(
      [
        missed.length > 0 ? `not reported: ${missed.join(', ')}` : '',
        falsePositives.length > 0
          ? `reported but must be ignored: ${falsePositives.join(', ')}`
          : '',
      ]
        .filter(Boolean)
        .join('; '),
    );
  }

  console.log(
    `verify:gitleaks ok: ${REPORTED.length} fixtures reported, ${IGNORED.length + IGNORED_BY_PATH.length} ignored.`,
  );
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
