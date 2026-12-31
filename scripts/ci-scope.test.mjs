import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { decide, isDocumentation } from './ci-scope.mjs';

describe('isDocumentation', () => {
  it.each(['README.md', 'CHANGELOG.md', 'deploy/kubernetes/README.md', 'screenshots/search.webp'])(
    'accepts %s',
    (file) => expect(isDocumentation(file)).toBe(true),
  );

  it.each([
    'AGENTS.md',
    'src/app/app.ts',
    'e2e/__screenshots__/configurator.png',
    '.github/workflows/test.yml',
    'package.json',
    'config/dashboard.example.yaml',
  ])('rejects %s, which a check reads', (file) => expect(isDocumentation(file)).toBe(false));
});

describe('decide', () => {
  let repository;
  const git = (...args) => execFileSync('git', args, { cwd: repository, encoding: 'utf8' }).trim();
  const commit = (file, content = file) => {
    writeFileSync(path.join(repository, file), content);
    git('add', '-A');
    git('commit', '-qm', file);
    return git('rev-parse', 'HEAD');
  };
  let base;
  let code;
  let docs;

  beforeAll(() => {
    repository = mkdtempSync(path.join(tmpdir(), 'ci-scope-'));
    git('init', '-q');
    git('config', 'user.email', 'ci@example.com');
    git('config', 'user.name', 'CI');
    base = commit('app.ts');
    code = commit('feature.ts');
    docs = commit('README.md');
  });

  afterAll(() => rmSync(repository, { recursive: true, force: true }));

  const passed = () => 'success';
  const run = (input, lastRun = passed) =>
    decide({ base, head: docs, before: code, ...input }, { cwd: repository, lastRun });

  it('skips a documentation push over a commit whose run passed', () => {
    expect(run({}).skip).toBe(true);
  });

  it.each(['failure', 'cancelled', null, undefined])(
    'runs everything when the previous run ended as %s',
    (conclusion) => {
      expect(run({}, () => conclusion).skip).toBe(false);
    },
  );

  it('runs everything when the push carries code', () => {
    expect(run({ head: code, before: base }).skip).toBe(false);
  });

  it('runs everything when the pull request has code and has just been opened', () => {
    expect(run({ before: '' }).skip).toBe(false);
  });

  it('skips a pull request that only ever changed documentation, without asking for a run', () => {
    const lastRun = vi.fn();

    expect(run({ base: code, before: '' }, lastRun).skip).toBe(true);
    expect(lastRun).not.toHaveBeenCalled();
  });

  it('runs everything after the history was rewritten', () => {
    git('checkout', '-q', '-b', 'rewritten', code);
    const rewritten = commit('CHANGELOG.md');

    expect(run({ head: rewritten, before: docs }).skip).toBe(false);
  });

  it('runs everything when the base moved past what the previous run tested', () => {
    git('checkout', '-q', '-b', 'moved', base);
    const moved = commit('other.ts');

    expect(run({ base: moved }).skip).toBe(false);
  });

  it('counts a file moved out of the code as a code change', () => {
    git('checkout', '-q', '-b', 'renamed', code);
    git('mv', 'feature.ts', 'feature.md');
    git('commit', '-qm', 'rename');

    expect(run({ base: code, head: git('rev-parse', 'HEAD') }).skip).toBe(false);
  });
});
