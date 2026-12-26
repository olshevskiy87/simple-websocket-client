const js = require('@eslint/js');
const stylistic = require('@stylistic/eslint-plugin');
const globals = require('globals');

module.exports = [
  js.configs.recommended,
  {
    files: ['index.js', 'background.js'],
    plugins: { '@stylistic': stylistic },
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: 'commonjs',
      globals: {
        ...globals.browser,
        ...globals.jquery,
        chrome: 'readonly',
        Atomics: 'readonly',
        SharedArrayBuffer: 'readonly',
      },
    },
    rules: {
      // ваши правила
      '@stylistic/indent': ['error', 4],
      '@stylistic/max-len': ['error', { code: 120, comments: 120 }],
      'func-names': ['error', 'never'],
      'no-undef': 'off',

      // часть того, что давал airbnb-base
      '@stylistic/quotes': ['error', 'single', { avoidEscape: true }],
      '@stylistic/semi': ['error', 'always'],
      '@stylistic/comma-dangle': ['error', 'always-multiline'],
      'no-var': 'error',
      'prefer-const': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
    },
  },
];
