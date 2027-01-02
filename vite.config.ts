import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { readAbout } from './scripts/about.ts';
import { valuesIn } from './scripts/android/values.ts';
import { fillGet } from './scripts/get.ts';
import { writeWorker } from './scripts/offline.ts';

const offline: Plugin = {
  name: 'offline',
  apply: 'build',
  closeBundle: () => writeWorker('dist'),
};

/** The page to get the app. It stands next to the app, and is no part of it. */
const get: Plugin = {
  name: 'get',
  transformIndexHtml: {
    order: 'pre',
    handler: (html, { path }) => (path === '/get.html' ? fillGet(html, valuesIn('.')) : html),
  },
};

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  define: { __ABOUT__: JSON.stringify(readAbout()) },
  plugins: [get, offline],
  // The Content-Security-Policy allows no fonts inside the CSS.
  build: {
    sourcemap: false,
    assetsInlineLimit: 0,
    // Each page has one script. The help for old browsers would be a second one.
    modulePreload: { polyfill: false },
    rolldownOptions: { input: ['index.html', 'get.html'] },
  },
  test: {
    include: [
      'src/**/*.test.{ts,tsx}',
      'scripts/**/*.test.ts',
      'tests/{architecture,factory}/**/*.test.ts',
    ],
  },
});
