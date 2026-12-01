import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:5187",
    headless: true,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node --import tsx src/server/node.ts --port 3017",
      url: "http://127.0.0.1:3017/api/health",
      reuseExistingServer: false,
      env: {
        DATABASE_PATH: "data/e2e.sqlite",
        DATABASE_URL: process.env.E2E_DATABASE_URL || "",
        DATABASE_URL_UNPOOLED: process.env.E2E_DATABASE_URL_UNPOOLED || "",
      },
      timeout: 30000,
    },
    {
      command: "node node_modules/vite/bin/vite.js --host 127.0.0.1",
      url: "http://127.0.0.1:5187",
      reuseExistingServer: false,
      timeout: 30000,
    },
  ],
});
