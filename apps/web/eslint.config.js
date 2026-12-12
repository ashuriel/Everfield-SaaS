import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig([
  globalIgnores(['dist', 'node_modules', 'playwright-report', 'test-results', '.cert', 'src/api/generated', 'dev-public']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
  },
  {
    // D4: la API solo se llama con rutas relativas del mismo origen (/api/v1).
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.name='fetch'] > Literal[value=/^https?:\\/\\//]",
          message: 'Usa rutas relativas /api/v1: la API se llama desde el mismo origen.',
        },
        {
          selector: "CallExpression[callee.name='fetch'] > TemplateLiteral > TemplateElement[value.raw=/^https?:\\/\\//]",
          message: 'Usa rutas relativas /api/v1: la API se llama desde el mismo origen.',
        },
        {
          selector: "NewExpression[callee.name='Request'] > Literal[value=/^https?:\\/\\//]",
          message: 'Usa rutas relativas /api/v1: la API se llama desde el mismo origen.',
        },
        {
          selector: "Property[key.name='baseUrl'] > Literal[value=/^https?:\\/\\//]",
          message: 'La base de la API es la ruta relativa /api/v1.',
        },
      ],
    },
  },
  {
    // D12: las pantallas usan modelos de vista; solo los adaptadores conocen los DTO generados.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/api/**', 'src/features/*/api.ts', 'src/features/*/api.test.ts', 'src/mocks/**', 'src/domain/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/api/generated', '**/api/generated/*', '**/generated/*'],
              message:
                'Las pantallas no importan tipos generados: usa los modelos de src/domain a través de features/<dominio>/api.ts.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['vite.config.ts', 'playwright.config.ts', 'e2e/**/*.ts'],
    languageOptions: {
      globals: globals.node,
    },
  },
])
