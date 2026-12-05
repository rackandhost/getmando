// @ts-check
const eslint = require('@eslint/js');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');
const globals = require('globals');

module.exports = tseslint.config(
  {
    ignores: ['dist/**', 'server/dist/**'],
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
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    extends: [eslint.configs.recommended],
    languageOptions: { globals: globals.node },
  },
);
