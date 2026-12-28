import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/*.spec.ts",
  use: {
    baseURL: process.env.CLARITY_URL || "http://127.0.0.1:8123",
    launchOptions: { executablePath: process.env.CHROME_PATH },
  },
  workers: 1,
});
