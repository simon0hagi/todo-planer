import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  // Lokaler Server und Build-Werkzeuge laufen in Node.
  {
    files: ['scripts/**/*.{mjs,ts}', 'sw/**/*.ts', 'vite.config.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  // Vorlage des Service Workers; BUILD_ID und PRECACHE_FILES setzt sw/plugin.ts davor.
  {
    files: ['sw/serviceWorker.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.serviceworker, BUILD_ID: 'readonly', PRECACHE_FILES: 'readonly' },
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Nutzertext nie als HTML einsetzen (docs: Regeln für Subagents).
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'dangerouslySetInnerHTML ist nicht erlaubt.',
        },
        {
          selector: "AssignmentExpression[left.property.name='innerHTML']",
          message: 'innerHTML ist nicht erlaubt.',
        },
      ],
    },
  },
);
