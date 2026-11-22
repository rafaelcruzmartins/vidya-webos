import js from "@eslint/js";
import globals from "globals";
import compat from "eslint-plugin-compat";

export default [
  { ignores: ["build/", "dist/", "node_modules/", "test-results/", "playwright-report/"] },
  js.configs.recommended,
  {
    // Código que roda na TV: browserslist "chrome 79" (package.json) +
    // eslint-plugin-compat acusa APIs que o Chromium 79 não tem.
    files: ["src/**/*.{js,jsx}"],
    plugins: { compat },
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, __APP_VERSION__: "readonly" },
    },
    settings: { polyfills: [] },
    rules: {
      "compat/compat": "error",
      "no-unused-vars": ["error", { varsIgnorePattern: "^[A-Z]", args: "none", caughtErrors: "none" }],
    },
  },
  {
    files: ["mock-server/**/*.js", "scripts/**/*.mjs", "test/**/*.js", "*.config.js", "tools/**/*.{js,mjs}"],
    languageOptions: { ecmaVersion: 2022, sourceType: "module", globals: { ...globals.node, ...globals.browser } },
  },
];
