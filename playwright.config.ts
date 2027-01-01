import { defineConfig, devices } from '@playwright/test';

/** Set E2E_PORT to test several copies of this repo at the same time. */
const port = Number(process.env.E2E_PORT ?? 4719);
const address = `http://127.0.0.1:${port}`;
/** The pages for developers are not in the built app, so Vite serves them itself. */
const devPort = port + 1000;
const vite = 'node node_modules/vite/bin/vite.js';

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: address },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'laptop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: [
    { command: `${vite} preview --host 127.0.0.1 --port ${port} --strictPort`, url: address },
    {
      command: `${vite} --host 127.0.0.1 --port ${devPort} --strictPort`,
      url: `http://127.0.0.1:${devPort}/dev/dice.html`,
    },
  ],
});
