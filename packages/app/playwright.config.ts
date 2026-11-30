import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests: the real app in headless Chromium, started from the Vite dev server.
 * Run them from the repo root with `pnpm e2e` (the first time: `pnpm e2e:install` for the browser).
 *
 * To add a spec, create `e2e/<name>.e2e.ts`; see `e2e/helpers.ts` for the shared steps. The port is
 * not the dev server's default, so a running `pnpm dev` is never mistaken for the test server;
 * set E2E_PORT to change it.
 */
const PORT = Number(process.env.E2E_PORT ?? 5217);

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    acceptDownloads: true,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    // Always its own server: one left running from another checkout would test the wrong code.
    // If the port is taken, run with E2E_PORT=<free port>.
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
