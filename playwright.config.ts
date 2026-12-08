import { randomUUID } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import { AUTH_TEST_ORIGIN, AUTH_TEST_SECRET } from "./tests/auth-test-env";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl || !new URL(testDatabaseUrl).pathname.endsWith("_test")) {
  throw new Error("Set TEST_DATABASE_URL to a disposable database ending in _test");
}
const aiSubject = process.env.TEST_AI_GOOGLE_SUB ??= `synthetic-meal-ai-${randomUUID()}`;

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: AUTH_TEST_ORIGIN,
    timezoneId: "Europe/Belgrade",
    trace: "retain-on-failure",
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    },
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [{
    command: "node tests/e2e/fixtures/gemini.mjs",
    url: "http://127.0.0.1:3101/health",
    reuseExistingServer: false,
  }, {
    command: "npm run start -- --hostname 127.0.0.1",
    url: AUTH_TEST_ORIGIN,
    // Own the server so tests cannot use real credentials or a different secret.
    reuseExistingServer: false,
    env: {
      DATABASE_URL: testDatabaseUrl,
      AUTH_SECRET: AUTH_TEST_SECRET,
      AUTH_URL: AUTH_TEST_ORIGIN,
      AUTH_TRUST_HOST: "true",
      AUTH_GOOGLE_ID: "synthetic-google-client",
      AUTH_GOOGLE_SECRET: "synthetic-google-secret",
      AI_MEALS_PILOT_GOOGLE_SUB: aiSubject,
      AI_MEALS_GEMINI_MODE: "synthetic",
      GEMINI_API_KEY: "synthetic-gemini-key",
      GEMINI_MODEL: "gemini-3.1-flash-lite",
      GOOGLE_GEMINI_BASE_URL: "http://127.0.0.1:3101",
    },
    timeout: 60_000,
  }],
});
