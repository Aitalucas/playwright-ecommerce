import { defineConfig, devices } from '@playwright/test';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '.auth/user.env') });

const BASE_URL = 'https://automationexercise.com/';

export default defineConfig({
  testDir: './tests',
  reporter: process.env.CI ? 'blob' : [['html', { open: 'never' }]],
  // The site is a public demo that sometimes answers "under heavy load (queue full)": retry everywhere.
  // A test that only passes on retry is still reported as "flaky", so real instability stays visible.
  retries: process.env.CI ? 2 : 1,
  use: {
    baseURL: BASE_URL,
    // Keep a trace + screenshot of failures so the HTML report shows what the page looked like
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'setup',
      testMatch: /.*\.setup\.ts/,
    },
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        storageState: '.auth/user.json',
      },
      dependencies: ['setup'],
    },
  ],
});