import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    // Build output, generated code, and third-party bundles are not ours to lint.
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/out/**',
      '**/build/**',
      'target/**',
      'cli/defineConfig.*',
      'src/renderer/src/locales/generated/**',
      'docs/.vitepress/cache/**',
      'tests/test-results/**',
      'tests/playwright-report/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
    },
  },
  {
    // Existing code still breaks these rules. They warn so that new errors fail CI
    // while the old findings are fixed. When a rule has no findings left, delete it
    // here so that it is an error again.
    rules: {
      '@typescript-eslint/ban-ts-comment': 'warn',
      '@typescript-eslint/no-empty-object-type': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-require-imports': 'warn',
      '@typescript-eslint/no-unsafe-declaration-merging': 'warn',
      '@typescript-eslint/no-unused-expressions': 'warn',
      '@typescript-eslint/no-unused-vars': 'warn',
      '@typescript-eslint/no-wrapper-object-types': 'warn',
      'no-case-declarations': 'warn',
      'no-constant-condition': 'warn',
      'no-empty': 'warn',
      'no-extra-boolean-cast': 'warn',
      'no-fallthrough': 'warn',
      'no-unassigned-vars': 'warn',
      'no-useless-assignment': 'warn',
      'no-useless-escape': 'warn',
      'no-var': 'warn',
      'prefer-const': 'warn',
      'preserve-caught-error': 'warn',
    },
  },
  {
    // These admin sockets live as long as the window, the app or the daemon, so
    // they must be able to recover from a close. `connectAdminWebsocket` gives
    // them that.
    files: [
      'src/renderer/**/*.ts',
      'src/main/**/*.ts',
      'wdocker/src/helpers/**/*.ts',
      'wdocker/src/daemon/daemon.ts',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.object.name='AdminWebsocket'][callee.property.name='connect']",
          message:
            'Use connectAdminWebsocket from @theweave/utils. AdminWebsocket.connect gives a socket that cannot recover from a close.',
        },
      ],
    },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
