import { defineConfig, devices } from '@playwright/test';

// Another port avoids testing the build of another copy: PORT=4180 npm run test:e2e
const address = `http://localhost:${process.env.PORT ?? 4173}/GuitarLibre/`;

/** Drives the production build, served under /GuitarLibre/ as on GitHub Pages. */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  timeout: 60_000,
  // The sounds are 4 MB to unpack, which takes a while on a busy computer.
  expect: { timeout: 15_000 },
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: address,
    trace: 'retain-on-failure',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: {
    command: `npx vite preview --port ${process.env.PORT ?? 4173} --strictPort`,
    url: address,
    reuseExistingServer: !process.env.CI,
  },
});
