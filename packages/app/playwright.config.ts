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
const PREVIEW = process.env.E2E_PREVIEW === "1";
// The house specs open their saved trace; their mouse traces are tagged @trace and left out of an
// ordinary run. `pnpm e2e:trace` (E2E_TRACE=1) runs only those, and rewrites the saved traces.
const TRACE = process.env.E2E_TRACE === "1";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  ...(TRACE ? { grep: /@trace/ } : { grepInvert: /@trace/ }),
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
    // E2E_PREVIEW=1 tests a production build instead (with the test hook built in), for
    // measuring: React's development build is several times slower (see drag-performance.e2e.ts).
    command: PREVIEW
      ? `npx vite build && npx vite preview --port ${PORT} --strictPort`
      : `npx vite --port ${PORT} --strictPort`,
    ...(PREVIEW && { env: { VITE_TEST_HOOK: "1" } }),
    timeout: 120_000,
    url: `http://localhost:${PORT}`,
    // Always its own server: one left running from another checkout would test the wrong code.
    // If the port is taken, run with E2E_PORT=<free port>.
    reuseExistingServer: false,
  },
});
