// Kök yapılandırma + bu paketin CommonJS olması (mongosh betikleri require ile alır).
import root from '../../eslint.config.mjs';

export default [
  ...root,
  {
    files: ['**/*.js'],
    languageOptions: { sourceType: 'commonjs' },
  },
];
