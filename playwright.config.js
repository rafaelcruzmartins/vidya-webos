import { defineConfig } from "@playwright/test";

export const MOCK_PORT = 31499;

// Os testes abrem o build de produção (build/app/index.html) via file://,
// como a TV faz. Rode `npm run build` antes (o `npm test` já faz isso).
export default defineConfig({
  testDir: "test/e2e",
  timeout: 90000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 1, // o mock guarda estado em memória
  reporter: [["list"]],
  use: {
    browserName: "chromium",
    viewport: { width: 1920, height: 1080 },
    // CHROMIUM_PATH: usa um Chromium já instalado em vez do baixado pelo Playwright.
    launchOptions: {
      args: ["--autoplay-policy=no-user-gesture-required"],
      executablePath: process.env.CHROMIUM_PATH || undefined,
    },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node mock-server/server.js",
    env: { PORT: String(MOCK_PORT), MOCK_CODEC: "vp9", MOCK_QUIET: "1" },
    url: `http://localhost:${MOCK_PORT}/isFirstStartUp`,
    reuseExistingServer: false,
  },
});
