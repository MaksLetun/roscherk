import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: '**/*.spec.js',
  use: { baseURL: process.env.TEST_BASE_URL || 'http://127.0.0.1:5180',
    launchOptions: { executablePath: process.env.CHROME_PATH || undefined } },
  webServer: process.env.TEST_BASE_URL ? undefined : {
    command: 'node server.mjs', url: 'http://127.0.0.1:5180', reuseExistingServer: !process.env.CI },
});
