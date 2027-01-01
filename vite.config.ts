import { defineConfig } from 'vitest/config';
import { readAbout } from './scripts/about.ts';

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  define: { __ABOUT__: JSON.stringify(readAbout()) },
  build: { sourcemap: false },
  test: {
    include: [
      'src/**/*.test.{ts,tsx}',
      'scripts/**/*.test.ts',
      'tests/{architecture,factory}/**/*.test.ts',
    ],
  },
});
