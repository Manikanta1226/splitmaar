import { defineConfig, devices } from '@playwright/test'

// Needs the local Supabase stack: npm run db:start
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 4,
  // The longest test takes about 13 seconds on its own. On a busy computer everything takes longer.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? 'github' : 'list',
  // The service worker answers from its own copy, which these tests could not intercept. offline.spec.ts turns it on.
  use: { baseURL: 'http://localhost:5173', trace: 'on-first-retry', serviceWorkers: 'block' },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 5173 --strictPort',
    // Shows the download button of the Android app.
    env: { VITE_GITHUB_REPO: 'example/splitmaar' },
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
