import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/** Set E2E_PORT to test several copies of this repo at the same time. */
const port = Number(process.env.E2E_PORT ?? 4719);
const address = `http://127.0.0.1:${port}`;
/** The pages for developers are not in the built app, so Vite serves them itself. */
const devPort = port + 1000;
const vite = 'node node_modules/vite/bin/vite.js';
/** Cloudflare's own server, on this computer only, so the built app gets its real headers. It needs no account. */
const wrangler = 'node node_modules/wrangler/bin/wrangler.js';
/** A folder of its own, so it cannot find a login of whoever runs the tests. */
const home = resolve('.wrangler/home');

/**
 * The engine of Safari, and Firefox, for what went wrong only there. Not every computer can start them, so
 * only with `E2E_ENGINES=1`.
 */
const otherEngines = [
  { name: 'webkit', use: { ...devices['iPhone 14'] } },
  { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
].map((project) => ({ ...project, testMatch: 'engines.spec.ts' }));

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: address },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'laptop', use: { ...devices['Desktop Chrome'] } },
    ...(process.env.E2E_ENGINES ? otherEngines : []),
  ],
  webServer: [
    {
      // Always with rooms, also when `wrangler.jsonc` turns them off. Else nobody could publish that.
      command: `${wrangler} dev --ip 127.0.0.1 --port ${port} --var ROOMS:on`,
      url: address,
      env: { HOME: home, XDG_CONFIG_HOME: home, CI: 'true' },
    },
    {
      // The same without rooms, for `rooms.spec.ts`. Two servers cannot keep their rooms in one folder.
      command: `${wrangler} dev --ip 127.0.0.1 --port ${port + 3000} --var ROOMS:off --persist-to .wrangler/off`,
      url: `http://127.0.0.1:${port + 3000}`,
      env: { HOME: home, XDG_CONFIG_HOME: home, CI: 'true' },
    },
    {
      command: `${vite} --host 127.0.0.1 --port ${devPort} --strictPort`,
      url: `http://127.0.0.1:${devPort}/dev/dice.html`,
    },
  ],
});
