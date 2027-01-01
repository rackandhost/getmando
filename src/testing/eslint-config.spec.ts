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

  describe('architecture boundaries', () => {
    const restricted = 'no-restricted-imports';

    it.each([
      ['a view', "import { A } from '../../views/dashboard/dashboard.component';"],
      ['a feature', "import { A } from '../../features/configurator/configurator.store';"],
      ['a shared component', "import { A } from '../../shared/components/app-card/app-card';"],
    ])('reports core importing %s', async (_name, code) => {
      expect(await lintRuleIds(`${code}\n`, 'src/app/core/services/sample.ts')).toContain(
        restricted,
      );
    });

    it('accepts core importing core', async () => {
      expect(
        await lintRuleIds(
          "import { A } from '../models/dashboard.models';\n",
          'src/app/core/services/sample.ts',
        ),
      ).not.toContain(restricted);
    });

    it.each([
      ['a view', "import { A } from '../../../views/dashboard/dashboard.component';"],
      ['a feature', "import { A } from '../../../features/configurator/configurator.store';"],
    ])('reports a shared component importing %s', async (_name, code) => {
      expect(
        await lintRuleIds(`${code}\n`, 'src/app/shared/components/sample/sample.component.ts'),
      ).toContain(restricted);
    });

    it('accepts a shared component importing core and its siblings', async () => {
      expect(
        await lintRuleIds(
          "import { A } from '../../../core/services/app.service';\nimport { B } from '../app-card/app-card';\n",
          'src/app/shared/components/sample/sample.component.ts',
        ),
      ).not.toContain(restricted);
    });

    it('reports a feature importing a view', async () => {
      expect(
        await lintRuleIds(
          "import { A } from '../../views/dashboard/dashboard.component';\n",
          'src/app/features/configurator/sample.ts',
        ),
      ).toContain(restricted);
    });

    it('reports the sidecar importing an app file other than the shared schema', async () => {
      expect(
        await lintRuleIds(
          "import { A } from '../../src/app/core/services/app.service';\n",
          'server/src/sample.ts',
        ),
      ).toContain(restricted);
    });

    it('accepts the sidecar importing the shared schema', async () => {
      expect(
        await lintRuleIds(
          "import { A } from '../../src/app/core/models/dashboard.models';\n",
          'server/src/sample.ts',
        ),
      ).not.toContain(restricted);
    });

    it('reports the shared schema importing Angular, rxjs or another app file', async () => {
      const schemaPath = 'src/app/core/models/dashboard.models.ts';

      for (const code of [
        "import { signal } from '@angular/core';",
        "import { of } from 'rxjs';",
        "import { A } from '../services/app.service';",
      ]) {
        expect(await lintRuleIds(`${code}\n`, schemaPath)).toContain(restricted);
      }
    });

    it('accepts the shared schema importing zod, js-yaml and the theme registry', async () => {
      expect(
        await lintRuleIds(
          "import { dump } from 'js-yaml';\nimport { z } from 'zod';\nimport { DEFAULT_THEME } from '../themes/theme.registry';\n",
          'src/app/core/models/dashboard.models.ts',
        ),
      ).not.toContain(restricted);
    });
  });

  describe('coding bans', () => {
    const folders = [
      'src/app/core/services',
      'src/app/shared/components/sample',
      'src/app/features/configurator',
      'src/app/views/dashboard',
      'src/testing',
    ];

    it.each(folders)('reports NgClass and NgStyle imports in %s', async (folder) => {
      for (const name of ['NgClass', 'NgStyle']) {
        expect(
          await lintRuleIds(`import { ${name} } from '@angular/common';\n`, `${folder}/sample.ts`),
        ).toContain('no-restricted-imports');
      }
    });

    it.each(folders)('reports a BehaviorSubject import in %s', async (folder) => {
      expect(
        await lintRuleIds("import { BehaviorSubject } from 'rxjs';\n", `${folder}/sample.ts`),
      ).toContain('no-restricted-imports');
    });

    it('accepts other rxjs and common imports', async () => {
      expect(
        await lintRuleIds(
          "import { Subject } from 'rxjs';\nimport { NgOptimizedImage } from '@angular/common';\n",
          'src/app/core/services/sample.ts',
        ),
      ).not.toContain('no-restricted-imports');
    });

    it('reports mutate() on a signal', async () => {
      expect(
        await lintRuleIds('const s = signal([1]);\ns.mutate((v) => v.push(2));\n', 'src/app/a.ts'),
      ).toContain('no-restricted-syntax');
    });

    it.each(['HostBinding', 'HostListener'])('reports @%s', async (decorator) => {
      const code = `class A {\n  @${decorator}('x') handler() {}\n}\n`;

      expect(await lintRuleIds(code, 'src/app/shared/directives/sample.directive.ts')).toContain(
        'no-restricted-syntax',
      );
    });

    it('reports a raw console call in the app', async () => {
      expect(await lintRuleIds('console.log(1);\n', 'src/app/core/services/sample.ts')).toContain(
        'no-console',
      );
    });

    it.each([
      'src/app/core/services/logger.service.ts',
      'src/app/core/errors/global-error-handler.ts',
      'src/main.ts',
    ])('accepts a console call in %s', async (filePath) => {
      expect(await lintRuleIds('console.error(1);\n', filePath)).not.toContain('no-console');
    });
  });
});
