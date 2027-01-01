import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { readAbout } from './scripts/about.ts';
import { writeWorker } from './scripts/offline.ts';

const offline: Plugin = {
  name: 'offline',
  apply: 'build',
  // Nothing is drawn before the theme is known. Vite drops this from index.html.
  transformIndexHtml: {
    order: 'post',
    handler: (html) => html.replace('<script type="module"', '$& blocking="render"'),
  },
  closeBundle: () => writeWorker('dist'),
};

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  define: { __ABOUT__: JSON.stringify(readAbout()) },
  plugins: [offline],
  // The Content-Security-Policy allows no fonts inside the CSS.
  build: { sourcemap: false, assetsInlineLimit: 0 },
  test: {
    include: [
      'src/**/*.test.{ts,tsx}',
      'scripts/**/*.test.ts',
      'tests/{architecture,factory}/**/*.test.ts',
    ],
  },
});
