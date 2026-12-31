// Decides whether a pull request run of test.yml can skip its test, browser and container jobs.
// It writes `skip=true|false` to $GITHUB_OUTPUT. Every doubt, and any failure of this script, runs
// everything: the jobs skip only on an explicit `true`.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Files no check reads. AGENTS.md is not one: a spec limits its length. */
export function isDocumentation(file) {
  if (file.startsWith('screenshots/')) return true;
  return file.endsWith('.md') && file !== 'AGENTS.md';
}

/**
 * `base` is the tip of the target branch, `head` the pushed commit and `before` the head of the
 * previous push (empty when there is none). `lastRun` answers how this workflow ended on a commit.
 */
export function decide({ base, head, before }, { cwd, lastRun }) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' });
  const isAncestor = (ancestor, descendant) => {
    try {
      git('merge-base', '--is-ancestor', ancestor, descendant);
      return true;
    } catch {
      return false;
    }
  };
  // Without rename detection a file moved out of the code still shows its old path.
  const onlyDocumentation = (range) => {
    const files = git('diff', '--name-only', '--no-renames', '-z', range)
      .split('\0')
      .filter(Boolean);
    return files.length > 0 && files.every(isDocumentation);
  };
  const full = (reason) => ({ skip: false, reason });

  if (onlyDocumentation(`${base}...${head}`)) {
    return { skip: true, reason: 'the pull request only changes documentation' };
  }
  if (!before) return full('there is no previous push to build on');
  if (!isAncestor(before, head)) return full('the history was rewritten');
  if (!isAncestor(base, before)) return full('the target branch moved since the previous push');
  if (!onlyDocumentation(`${before}..${head}`))
    return full('the push changes more than documentation');
  const conclusion = lastRun(before);
  if (conclusion !== 'success') return full(`the previous run ended as ${conclusion ?? 'unknown'}`);
  return { skip: true, reason: `documentation only since ${before}, which passed` };
}

/** The conclusion of the newest pull request run of test.yml on a commit. */
function lastWorkflowRun(commit) {
  const query = `repos/${process.env.GITHUB_REPOSITORY}/actions/workflows/test.yml/runs?head_sha=${commit}&event=pull_request&per_page=1`;
  return execFileSync('gh', ['api', query, '--jq', '.workflow_runs[0].conclusion'], {
    encoding: 'utf8',
  }).trim();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { BASE_SHA, HEAD_SHA, BEFORE_SHA = '', GITHUB_OUTPUT } = process.env;
  const { skip, reason } = decide(
    { base: BASE_SHA, head: HEAD_SHA, before: BEFORE_SHA },
    { cwd: process.cwd(), lastRun: lastWorkflowRun },
  );
  console.log(`${skip ? 'Skipping' : 'Running'} the test jobs: ${reason}.`);
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `skip=${skip}\n`);
}
