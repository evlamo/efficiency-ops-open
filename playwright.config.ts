import { defineConfig } from "@playwright/test";

/** Each file starts what it needs on the same port, so one runs at a time. */
export default defineConfig({
  testDir: "tests/browser",
  workers: 1,
  timeout: 60_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  use: { viewport: { width: 1280, height: 860 }, screenshot: "only-on-failure" },
  expect: { timeout: 7_000 },
});
