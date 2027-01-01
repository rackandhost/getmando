// @ts-check
const eslint = require('@eslint/js');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');
const globals = require('globals');

const bannedImports = [
  {
    name: '@angular/common',
    importNames: ['NgClass', 'NgStyle'],
    message: 'Use class and style bindings instead of NgClass and NgStyle.',
  },
  {
    name: 'rxjs',
    importNames: ['BehaviorSubject'],
    message: 'Expose readonly signals over private writable signals instead of a BehaviorSubject.',
  },
];

module.exports = tseslint.config(
  {
    ignores: ['dist/**', 'server/dist/**', 'playwright-report/**', 'test-results/**'],
  },
  {
    files: ['src/**/*.ts', 'test-setup.ts'],
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      ...angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'app',
          style: 'kebab-case',
        },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    files: ['src/**/*.spec.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': 'off',
    },
  },
  {
    files: ['src/app/core/services/icon.service.ts'],
    rules: {
      '@angular-eslint/prefer-inject': 'off',
    },
  },
  {
    files: ['src/**/*.html'],
    extends: [...angular.configs.templateRecommended, ...angular.configs.templateAccessibility],
    rules: {
      '@angular-eslint/template/prefer-control-flow': 'error',
      '@angular-eslint/template/prefer-ngsrc': 'error',
      // The dialog's own click and keydown handlers close it on a backdrop click and on Escape; it is
      // not a custom widget that needs a tabindex. `form` is the rule's default.
      '@angular-eslint/template/interactive-supports-focus': [
        'error',
        { allowList: ['form', 'dialog'] },
      ],
      // `app-select` renders the labelled control, so a label that wraps it is associated.
      '@angular-eslint/template/label-has-associated-control': [
        'error',
        { controlComponents: ['app-select'] },
      ],
    },
  },
  {
    // These icons come from the user's YAML (remote URLs or data URIs of unknown size), which
    // NgOptimizedImage cannot size or load; AGENTS.md asks for it on static images only.
    files: [
      'src/app/features/configurator/components/collection-editor.component.html',
      'src/app/shared/components/app-card/app-card.component.html',
      'src/app/shared/components/search-modal/search-modal.component.html',
    ],
    rules: {
      '@angular-eslint/template/prefer-ngsrc': 'off',
    },
  },
  {
    // Both handle keydown for focusable descendants (the editor's fields, the listbox's options),
    // so the container itself is not a tab stop.
    files: [
      'src/app/features/configurator/components/collection-editor.component.html',
      'src/app/shared/components/app-select/app-select.component.html',
    ],
    rules: {
      '@angular-eslint/template/interactive-supports-focus': 'off',
    },
  },
  {
    files: ['server/src/**/*.ts'],
    extends: [eslint.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { globals: globals.node },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^\\.\\.(/\\.\\.)+(?!/src/app/core/models/dashboard\\.models$)',
              message:
                'The sidecar imports exactly one app file: src/app/core/models/dashboard.models.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs', 'e2e/**/*.mjs'],
    extends: [eslint.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    // Browser tests run in Node (Playwright); they never import the app, so the app's boundaries,
    // Angular rules and bans do not apply. `no-console` is not enabled outside `src/`.
    files: ['e2e/**/*.ts', 'playwright.config.ts'],
    extends: [eslint.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  // AGENTS.md bans for the whole app. `no-restricted-imports` is one rule per file, so the boundary
  // blocks below repeat `bannedImports` in their own options.
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-console': 'error',
      'no-restricted-imports': ['error', { paths: bannedImports }],
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='mutate']",
          message: 'Do not use mutate() on signals; use update() or set().',
        },
        {
          selector: 'Decorator[expression.callee.name=/^(HostBinding|HostListener)$/]',
          message: 'Use the `host` object of @Component or @Directive instead of host decorators.',
        },
      ],
    },
  },
  {
    // LoggerService is the app's one door to the console; the global error handler's fallback and the
    // bootstrap failure in main.ts run when no service can be relied on.
    files: [
      'src/app/core/services/logger.service.ts',
      'src/app/core/errors/global-error-handler.ts',
      'src/main.ts',
    ],
    rules: { 'no-console': 'off' },
  },
  // Architecture boundaries (AGENTS.md "Architecture Boundaries" 2, 3, 4 and 7). Each block sets the
  // whole `no-restricted-imports` rule for its files, so a file matched by two blocks gets the last one.
  {
    files: ['src/app/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: bannedImports,
          patterns: [
            {
              regex: '(^|/)(views|features)/|(^|/)shared/components/',
              message: 'core/ must not depend on views/, features/ or shared/components/.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/app/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: bannedImports,
          patterns: [
            {
              regex: '(^|/)(views|features)/',
              message: 'shared/ must not depend on views/ or features/.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/app/features/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: bannedImports,
          patterns: [
            {
              regex: '(^|/)views/',
              message: 'Nothing depends back into a view; features/ must not import views/.',
            },
          ],
        },
      ],
    },
  },
  {
    // The sidecar bundles this one file to share the schema and the YAML format; it must stay free of
    // Angular, rxjs and the rest of the app. The theme registry is the only app file it may import;
    // zod and js-yaml are sidecar dependencies too.
    files: ['src/app/core/models/dashboard.models.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?!zod$|js-yaml$|\\.\\./themes/theme\\.registry$)',
              message:
                'dashboard.models.ts is bundled by the sidecar: import only zod, js-yaml and the theme registry.',
            },
          ],
        },
      ],
    },
  },
);
