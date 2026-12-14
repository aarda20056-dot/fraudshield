// Kök yapılandırma + CommonJS; seed.js ve check.js komut satırı betikleridir, terminale yazar.
import root from '../../eslint.config.mjs';

export default [
  ...root,
  {
    files: ['**/*.js'],
    languageOptions: { sourceType: 'commonjs' },
  },
  {
    files: ['seed.js', 'check.js'],
    rules: { 'no-console': 'off' },
  },
];
