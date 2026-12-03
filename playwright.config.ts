import { defineConfig, devices } from "@playwright/test";

// Uses the Google Chrome already installed on the machine/CI runner (no browser download).
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env["CI"]),
  retries: process.env["CI"] ? 1 : 0,
  reporter: process.env["CI"] ? "github" : "list",
  use: { baseURL: "http://localhost:4273", trace: "retain-on-failure" },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chrome" } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
  ],
  webServer: {
    command: "npm run build && npm run preview -- --port 4273 --strictPort",
    url: "http://localhost:4273",
    reuseExistingServer: false, // never test a stale server left on the port by something else
    timeout: 120_000,
  },
});
