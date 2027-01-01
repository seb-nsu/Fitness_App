import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Surface tests in a real browser: `pnpm test:e2e` (builds both parts first). Logic is tested with Vitest.
// Without an installed Playwright browser, FITCORE_CHROMIUM can point to another Chromium or Edge.

const own = process.env.FITCORE_CHROMIUM ?? "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  timeout: 30_000,
  use: {
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
    ...(existsSync(own) ? { launchOptions: { executablePath: own } } : {}),
  },
  projects: [
    { name: "studio", testMatch: "studio.test.ts", use: { ...devices["Desktop Edge"], channel: undefined, viewport: { width: 1280, height: 800 }, baseURL: "http://localhost:5180" } },
    // Size of the iPhone in Chromium. Safari itself stays a manual check on the phone.
    { name: "player", testMatch: "player.test.ts", use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL: "http://localhost:4173" } },
  ],
  webServer: [
    { command: "pnpm --filter @fitcore/studio preview", url: "http://localhost:5180", reuseExistingServer: false },
    { command: "pnpm --filter @fitcore/player exec vite preview --port 4173 --strictPort --host localhost", url: "http://localhost:4173", reuseExistingServer: false },
  ],
});
