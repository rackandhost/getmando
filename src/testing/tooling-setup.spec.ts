import { promises as fs } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const repositoryRoot = process.cwd();

async function readRepositoryFile(relativePath: string) {
  return fs.readFile(path.join(repositoryRoot, relativePath), 'utf8');
}

async function readRepositoryJson<T>(relativePath: string) {
  return JSON.parse(await readRepositoryFile(relativePath)) as T;
}

type PackageJson = {
  scripts?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

type AngularWorkspace = {
  projects?: {
    getmando?: {
      architect?: {
        lint?: {
          builder?: string;
          options?: {
            eslintConfig?: string;
            lintFilePatterns?: string[];
          };
        };
      };
    };
  };
};

/**
 * What Prettier owns: the app sources and styles, the sidecar, the scripts, the TypeScript and build
 * configuration, the example config and deployment YAML, and the workflow files. Markdown, lockfiles
 * and `package.json` (npm rewrites it) are left out.
 */
const FORMATTED_FILES = [
  '"src/**/*.{ts,html,scss,css}"',
  '"server/src/**/*.ts"',
  'server/vitest.config.ts',
  'server/tsconfig.json',
  '"scripts/**/*.mjs"',
  '"e2e/**/*.{ts,mjs}"',
  'playwright.config.ts',
  'e2e/tsconfig.json',
  'angular.json',
  '"tsconfig*.json"',
  'proxy.conf.json',
  '.postcssrc.json',
  '"config/*.yaml"',
  '"deploy/**/*.yaml"',
  '".github/**/*.yml"',
  '".forgejo/**/*.yml"',
].join(' ');

describe('repository tooling setup', () => {
  it('defines eslint, scoped prettier, and husky tooling', async () => {
    const packageJson = await readRepositoryJson<PackageJson>('package.json');

    expect(packageJson.scripts).toMatchObject({
      lint: 'ng lint',
      format: `prettier --write ${FORMATTED_FILES}`,
      'format:check': `prettier --check ${FORMATTED_FILES}`,
      prepare: 'husky',
    });
    expect(packageJson.devDependencies).toMatchObject({
      '@angular-eslint/builder': expect.any(String),
      '@eslint/js': expect.any(String),
      'angular-eslint': expect.any(String),
      eslint: expect.any(String),
      husky: expect.any(String),
      'lint-staged': expect.any(String),
      prettier: expect.any(String),
      'typescript-eslint': expect.any(String),
    });
  });

  it('does not configure a repository-wide prettier baseline', async () => {
    await expect(fs.access(path.join(repositoryRoot, '.prettierignore'))).rejects.toThrow();
  });

  it('lints staged TypeScript and formats only staged source files', async () => {
    const packageJson = await readRepositoryJson<
      PackageJson & { 'lint-staged'?: Record<string, string | string[]> }
    >('package.json');

    expect(packageJson['lint-staged']).toEqual({
      'src/**/*.ts': ['eslint --fix', 'prettier --write'],
      'src/**/*.html': ['eslint --fix', 'prettier --write'],
      'src/**/*.{scss,css}': 'prettier --write',
      'server/src/**/*.ts': ['eslint --fix', 'prettier --write'],
      'scripts/**/*.mjs': ['eslint --fix', 'prettier --write'],
      '{e2e/**/*.{ts,mjs},playwright.config.ts}': ['eslint --fix', 'prettier --write'],
      'test-setup.ts': 'eslint --fix',
      '{angular.json,proxy.conf.json,.postcssrc.json,tsconfig*.json,server/tsconfig.json,server/vitest.config.ts,e2e/tsconfig.json}':
        'prettier --write',
      '{config,deploy}/**/*.yaml': 'prettier --write',
      '{.github,.forgejo}/**/*.yml': 'prettier --write',
    });
  });

  it('adds an Angular lint target backed by the flat eslint config', async () => {
    const workspace = await readRepositoryJson<AngularWorkspace>('angular.json');
    const lintTarget = workspace.projects?.getmando?.architect?.lint;

    expect(lintTarget).toEqual({
      builder: '@angular-eslint/builder:lint',
      options: {
        eslintConfig: 'eslint.config.js',
        lintFilePatterns: [
          'src/**/*.ts',
          'src/**/*.html',
          'test-setup.ts',
          'server/src/**/*.ts',
          'scripts/**/*.mjs',
          'e2e/**/*.{ts,mjs}',
          'playwright.config.ts',
        ],
      },
    });
  });

  it('wires pull request CI to run eslint and scoped formatting before tests and a production build', async () => {
    const workflow = await readRepositoryFile('.github/workflows/test.yml');

    expect(workflow).toContain('- name: Run lint');
    expect(workflow).toContain('run: npm run lint');
    expect(workflow).toContain('- name: Check source formatting');
    expect(workflow).toContain('run: npm run format:check');
    expect(workflow.indexOf('- name: Run lint')).toBeLessThan(
      workflow.indexOf('- name: Run tests'),
    );
    expect(workflow.indexOf('- name: Check source formatting')).toBeLessThan(
      workflow.indexOf('- name: Run tests'),
    );
    expect(workflow).toContain('- name: Build production application');
    expect(workflow).toContain('run: npm run build -- --configuration production');
    expect(workflow.indexOf('- name: Build production application')).toBeGreaterThan(
      workflow.indexOf('- name: Run tests'),
    );
  });

  it('runs the browser job in the Playwright image of the installed @playwright/test version', async () => {
    const workflow = await readRepositoryFile('.github/workflows/test.yml');
    const packageJson = JSON.parse(await readRepositoryFile('package.json')) as {
      devDependencies: Record<string, string>;
    };

    expect(workflow).toContain('npx playwright test');
    expect(workflow).toContain('npx lhci autorun --config=lighthouserc.desktop.json');
    expect(workflow).toContain('npx lhci autorun --config=lighthouserc.mobile.json');
    expect(workflow).toContain(
      `image: mcr.microsoft.com/playwright:v${packageJson.devDependencies['@playwright/test']}-noble`,
    );
  });

  // AGENTS.md is loaded into every agent session: past this size it crowds out the task. Move detail
  // to ARCHITECTURE.md and link to it instead of raising the number.
  it('keeps AGENTS.md within its line budget', async () => {
    const agents = await readRepositoryFile('AGENTS.md');

    expect(agents.trimEnd().split('\n').length).toBeLessThanOrEqual(330);
  });

  it('sends every Dependabot version update to develop', async () => {
    const config = await readRepositoryFile('.github/dependabot.yml');
    const ecosystems = config.match(/^ {2}- package-ecosystem:/gm) ?? [];
    const targets = config.match(/^ {4}target-branch: develop$/gm) ?? [];

    expect(ecosystems.length).toBeGreaterThan(0);
    expect(targets).toHaveLength(ecosystems.length);
  });

  // `public/` is copied into the web root, and `public/config/` holds the developer's own
  // configuration and backups.
  it('keeps the local runtime config out of the Docker build context', async () => {
    const ignored = (await readRepositoryFile('.dockerignore')).split('\n');

    expect(ignored).toContain('public/config');
  });

  it('creates a husky pre-commit hook that runs lint-staged', async () => {
    const preCommitHook = await readRepositoryFile('.husky/pre-commit');

    expect(preCommitHook).toContain('npm exec lint-staged');
  });

  it('creates the flat eslint config needed by the Angular lint target', async () => {
    const eslintConfig = await readRepositoryFile('eslint.config.js');

    expect(eslintConfig).toContain("const angular = require('angular-eslint');");
    expect(eslintConfig).toContain('angular.processInlineTemplates');
    expect(eslintConfig).toContain("files: ['src/**/*.html']");
  });
});
