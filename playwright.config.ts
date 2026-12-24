import { rmSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const PORT = 3200;
const DATA_DIR = '.data/e2e';

// Every run starts with an empty database. Test workers load this file too, and must leave it alone.
if (!process.env.TEST_WORKER_INDEX) rmSync(DATA_DIR, { recursive: true, force: true });

/**
 * Runs against a production build, because offline behaviour only exists there.
 * Everything else is local: embedded database, files on disk, test payments.
 * Set CHROME_PATH to use an installed Chrome instead of Playwright's own.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    launchOptions: {
      // Without a UTF-8 locale, Chrome on Linux cannot name a download "Léa.zip".
      env: { ...process.env, LC_ALL: 'C.UTF-8' } as Record<string, string>,
      executablePath: process.env.CHROME_PATH,
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run build && npm run start -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 240_000,
    // A server left running would quietly test yesterday's build.
    reuseExistingServer: false,
    env: { ALLOW_LOCAL_SERVICES: 'true', DATA_DIR, APP_URL: `http://localhost:${PORT}` },
  },
});
