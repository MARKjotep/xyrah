import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright E2E layer for the real Rossa + Yvee app.
 *
 * `bun test` owns unit/integration suites; this config owns browser specs. The
 * `*.e2e.ts` suffix keeps Bun's `*.test.ts` / `*.spec.ts` discovery out of the
 * browser layer (Bun also glob-matches `*.spec.ts`).
 *
 * The dev server is HTTPS-only (`.env` TLS_KEY/TLS_CERT) on port 3000, so every
 * request needs `ignoreHTTPSErrors`. `webServer` builds the client bundle first
 * (the server imports `../client`) and then boots `server/serve.ts`. Workers
 * are pinned to one because the chat and auth specs share the SQLite database
 * and the lab socket topic.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.e2e.ts",
  // One worker: chat topic membership and the auth SQLite store are shared.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "https://localhost:3000",
    ignoreHTTPSErrors: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "bun run builder/html_builder.ts && bun run server/serve.ts",
    url: "https://localhost:3000/",
    ignoreHTTPSErrors: true,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
