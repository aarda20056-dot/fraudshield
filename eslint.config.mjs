// Shared ESLint config of the Node workspaces (gateway, services/link-check,
// services/notification, services/complaint-soap).
// ESLint looks for the nearest config upwards from each linted file, so
// "npm run lint -w <workspace>" lands here; a folder with its own config
// (frontend/) keeps using that one.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['**/node_modules/', '**/coverage/', 'frontend/', 'services/ml-service/'] },
  js.configs.recommended,
  {
    files: ['**/*.js', '**/*.mjs'],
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
    files: [
      'gateway/scripts/**/*.js',
      'gateway/src/server.js',
      'services/complaint-soap/scripts/**/*.js',
      'services/notification/scripts/**/*.js',
      '.github/scripts/**/*.mjs',
    ],
    rules: { 'no-console': 'off' },
  },
  {
    // Run by mongosh, which provides these globals.
    files: ['gateway/scripts/**/*.mongosh.js'],
    languageOptions: { globals: { db: 'readonly', print: 'readonly' } },
  },
];
