import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['dist/**', 'coverage/**', '.npm-cache/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
);
