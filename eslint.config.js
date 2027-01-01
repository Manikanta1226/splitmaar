import js from '@eslint/js'
import vue from 'eslint-plugin-vue'
import globals from 'globals'
import ts from 'typescript-eslint'

export default ts.config(
  { ignores: ['dist', '.wrangler', 'android', 'supabase', 'src/api/database.types.ts', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...vue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: ts.parser } },
  },
  {
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      // Formatting is left to the editor.
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      'vue/html-closing-bracket-newline': 'off',
      // A component without its import shows nothing at all, without an error. Vuetify's own are found by the build.
      'vue/no-undef-components': ['error', { ignorePatterns: ['^v-', '^router-', '^RouterLink$'] }],
      // Vuetify slots such as #item.name need this.
      'vue/valid-v-slot': ['error', { allowModifiers: true }],
    },
  },
  {
    // Money logic stays free of the framework and the backend.
    files: ['src/domain/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['vue', 'vue-*', '@supabase/*', '@/*', 'pinia', 'vuetify*'] }],
    },
  },
  {
    // A forgotten await can hide a failed save, or a failed property test.
    files: ['src/**/*.ts', 'e2e/**/*.ts', 'worker/**/*.ts'],
    languageOptions: { parserOptions: { projectService: true } },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
  { files: ['scripts/**', '*.config.*', 'e2e/**'], languageOptions: { globals: globals.node } },
)
