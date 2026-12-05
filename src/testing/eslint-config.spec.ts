import path from 'node:path';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const repositoryRoot = process.cwd();
const eslint = new ESLint({
  cwd: repositoryRoot,
  overrideConfigFile: path.join(repositoryRoot, 'eslint.config.js'),
});

async function lintRuleIds(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath: path.join(repositoryRoot, filePath) });
  return result.messages.map((message) => message.ruleId);
}

describe('eslint configuration', () => {
  describe('templates', () => {
    const templatePath = 'src/app/shared/components/sample/sample.component.html';

    it('reports an image without alt text in an external template', async () => {
      expect(await lintRuleIds('<img src="a.png" />\n', templatePath)).toContain(
        '@angular-eslint/template/alt-text',
      );
    });

    it('accepts an image with alt text', async () => {
      expect(await lintRuleIds('<img src="a.png" alt="" />\n', templatePath)).not.toContain(
        '@angular-eslint/template/alt-text',
      );
    });

    it('lints inline templates', async () => {
      const code = [
        "import { Component } from '@angular/core';",
        '',
        '@Component({',
        "  selector: 'app-sample',",
        '  template: `<img src="a.png" />`,',
        '})',
        'export class SampleComponent {}',
        '',
      ].join('\n');

      expect(
        await lintRuleIds(code, 'src/app/shared/components/sample/sample.component.ts'),
      ).toContain('@angular-eslint/template/alt-text');
    });

    it('reports a legacy structural directive', async () => {
      expect(await lintRuleIds('<p *ngIf="visible">Hello</p>\n', templatePath)).toContain(
        '@angular-eslint/template/prefer-control-flow',
      );
    });

    it('reports a click handler on an element that cannot take focus', async () => {
      expect(await lintRuleIds('<div (click)="close()">Close</div>\n', templatePath)).toContain(
        '@angular-eslint/template/interactive-supports-focus',
      );
    });

    it('accepts a dialog that closes on a backdrop click', async () => {
      expect(
        await lintRuleIds('<dialog (click)="close()"></dialog>\n', templatePath),
      ).not.toContain('@angular-eslint/template/interactive-supports-focus');
    });

    it('reports a label that wraps nothing it can label', async () => {
      expect(await lintRuleIds('<label>Name <span>x</span></label>\n', templatePath)).toContain(
        '@angular-eslint/template/label-has-associated-control',
      );
    });

    it('accepts a label that wraps the select component', async () => {
      expect(
        await lintRuleIds('<label>Category <app-select /></label>\n', templatePath),
      ).not.toContain('@angular-eslint/template/label-has-associated-control');
    });
  });

  describe('sidecar and scripts', () => {
    it('reports an explicit any in the sidecar', async () => {
      expect(await lintRuleIds('export const value: any = 1;\n', 'server/src/sample.ts')).toContain(
        '@typescript-eslint/no-explicit-any',
      );
    });

    it('knows the Node globals in the sidecar', async () => {
      expect(
        await lintRuleIds('export const port = process.env["PORT"];\n', 'server/src/sample.ts'),
      ).not.toContain('no-undef');
    });

    it('reports an unused variable in a script', async () => {
      expect(await lintRuleIds('const unused = 1;\n', 'scripts/sample.mjs')).toContain(
        'no-unused-vars',
      );
    });

    it('knows the Node globals in a script', async () => {
      expect(await lintRuleIds('console.log(process.argv);\n', 'scripts/sample.mjs')).not.toContain(
        'no-undef',
      );
    });
  });
});
