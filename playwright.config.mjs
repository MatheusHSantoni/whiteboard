import { defineConfig } from "@playwright/test";
import process from "node:process";

const baseURL = "http://127.0.0.1:4173";
const isCI = !!process.env.CI;

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    channel: process.env.BBOARD_BROWSER_CHANNEL ?? process.env.WHITEBOARD_BROWSER_CHANNEL,
    launchOptions: process.env.BBOARD_BROWSER_EXECUTABLE
      ? { executablePath: process.env.BBOARD_BROWSER_EXECUTABLE }
      : undefined,
    trace: "on-first-retry",
  },
  webServer: {
    command: "npm run dev -- --port 4173",
    url: baseURL,
    reuseExistingServer: !isCI,
  },
});
