import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'coverage/'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      eqeqeq: ['error', 'always'],
      'no-console': 'error',
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
  {
    // Command-line entry points report to the terminal.
    files: ['scripts/**/*.js', 'src/server.js'],
    rules: { 'no-console': 'off' },
  },
  {
    // Run by mongosh, which provides these globals.
    files: ['scripts/**/*.mongosh.js'],
    languageOptions: { globals: { db: 'readonly', print: 'readonly' } },
  },
];
