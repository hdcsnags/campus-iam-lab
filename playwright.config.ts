import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e", fullyParallel: true, retries: 0, reporter: [["list"], ["html", { open: "never" }]],
  use: { actionTimeout: 10_000, baseURL: "http://127.0.0.1:4179/campus-iam-lab/", trace: "retain-on-failure", viewport: { width: 1440, height: 900 } },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }, { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } } }],
  webServer: { command: "npm run build && node tests/e2e/server.mjs", url: "http://127.0.0.1:4179/campus-iam-lab/", timeout: 120_000, reuseExistingServer: !process.env.CI },
});
