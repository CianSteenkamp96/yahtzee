import { defineConfig } from '@playwright/test';

/** Tests of the Android app on the phone of `scripts/android/phone.sh`. There is one phone, so one test at a time. */
export default defineConfig({
  testDir: 'tests/android',
  outputDir: 'test-results/android',
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 20_000 },
});
