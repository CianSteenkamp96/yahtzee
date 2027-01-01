import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { startWith } from './known-dice.ts';

/** The screen of a phone that stays on in a game. The locks are made up, because a test browser may not ask for a real one. */

declare global {
  interface Window {
    asks: number;
    lets: number;
  }
}

const MINUTE = 60_000;

async function open(page: Page) {
  await page.addInitScript(() => {
    window.asks = 0;
    window.lets = 0;
    const request = async () => {
      window.asks++;
      return { release: async () => void window.lets++ };
    };
    Object.defineProperty(navigator, 'wakeLock', { value: { request } });
  });
  await page.clock.install();
  await page.goto('/');
}
/** How often the page asked for the screen, and let it go. */
const locks = (page: Page) => page.evaluate(() => [window.asks, window.lets]);
const show = (page: Page, isShown: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, !isShown);

test('a game keeps the screen on, and asks again after the page was hidden', async ({ page }) => {
  await open(page);
  expect(await locks(page)).toEqual([0, 0]);
  await startWith(page, {});
  await expect.poll(() => locks(page)).toEqual([1, 0]);
  await show(page, false);
  await expect.poll(() => locks(page)).toEqual([1, 1]);
  await show(page, true);
  await expect.poll(() => locks(page)).toEqual([2, 1]);
  await page.goBack();
  await expect.poll(() => locks(page)).toEqual([2, 2]);
});

test('a roll begins the 5 minutes again, also without a touch', async ({ page }) => {
  await open(page);
  await startWith(page, {});
  await expect.poll(() => locks(page)).toEqual([1, 0]);
  await page.clock.fastForward(4 * MINUTE);
  // As shaking does. A real click is a touch too.
  await page
    .getByRole('button', { name: 'Roll' })
    .evaluate((roll) => (roll as HTMLElement).click());
  await page.clock.runFor(10_000);
  await expect(page.getByRole('button', { name: /^Yahtzee, worth/ })).toBeVisible();
  await page.clock.fastForward(4 * MINUTE);
  expect(await locks(page)).toEqual([1, 0]);
  await page.clock.fastForward(2 * MINUTE);
  await expect.poll(() => locks(page)).toEqual([1, 1]);
});
