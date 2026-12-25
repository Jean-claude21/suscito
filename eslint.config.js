import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const node = {
  URL: 'readonly',
  console: 'readonly',
  process: 'readonly',
  fetch: 'readonly',
  setTimeout: 'readonly',
};

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['apps/web/public/*.js'],
    languageOptions: {
      globals: { document: 'readonly', navigator: 'readonly', matchMedia: 'readonly' },
    },
  },
  { files: ['**/*.mjs'], languageOptions: { globals: node } },
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } },
);
