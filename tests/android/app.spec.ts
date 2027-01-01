import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { button, chooseTheme, knownDice, nextDice, saved, startWith } from '../e2e/known-dice.ts';
import * as phone from './phone.ts';

/** What only the Android app has, and the browser tests cannot see. The rest is tested in `tests/e2e/`. */

declare global {
  interface Window {
    /** What the page tried to load and may not. */
    refused: string[];
  }
}

const APK = process.env.ANDROID_APK ?? 'android/app/build/outputs/apk/trial/app-trial.apk';
let id = '';

test.beforeEach(async () => {
  await phone.isOn();
  id = phone.install(APK);
});

// biome-ignore lint/correctness/noEmptyPattern: Playwright reads what a test wants from this.
test.afterEach(async ({}, info) => {
  if (info.status === info.expectedStatus) return;
  await info.attach('screen', { body: phone.picture(), contentType: 'image/png' });
});

/** The page with dice that the test knows. A page of the app itself cannot do that. */
async function known(page: Page) {
  await knownDice(page);
  await page.addInitScript(() => {
    window.refused = [];
    addEventListener('securitypolicyviolation', ({ effectiveDirective, blockedURI }) =>
      window.refused.push(`${effectiveDirective} ${blockedURI}`),
    );
  });
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).waitFor();
  return page;
}
const open = async () => known(await phone.openApp(id));
const shown = (page: Page, text: string | RegExp) => page.getByRole('main').getByText(text);

async function roll(page: Page, ...dice: number[]) {
  await nextDice(page, ...dice);
  await button(page, 'Roll').click();
}
async function score(page: Page, row: string) {
  await button(page, new RegExp(`^${row}, worth`)).click();
  await button(page, /^Score/).click();
}

test('a whole game against a bot works without a connection', async () => {
  phone.setOffline(true);
  try {
    const page = await open();
    await expect.poll(phone.isOffline).toBe(true);
    const workers = await page.evaluate(() => navigator.serviceWorker.getRegistrations());
    expect(workers).toEqual([]);
    await startWith(page, { bots: 1 });
    const rows = ['Ones', 'Twos', 'Threes', 'Fours', 'Fives', 'Sixes', 'Three of a kind'].concat([
      'Four of a kind',
      'Full house',
      'Small straight',
      'Large straight',
      'Yahtzee',
      'Chance',
    ]);
    for (const [round, row] of rows.entries()) {
      await expect(shown(page, `Round ${round + 1} of 13`)).toBeVisible();
      await roll(page, 1, 2, 3, 4, 5);
      await score(page, row);
    }
    // 15 above, 30 and 40 for the straights, and 15 for Chance.
    await expect(page.getByRole('row', { name: 'Total' }).getByRole('cell').first()).toHaveText(
      '100',
    );
    expect((await saved(page)).finished).toBe(1);
  } finally {
    phone.setOffline(false);
  }
});

test('a throw is heard and felt, and shaking the phone rolls', async () => {
  const page = await open();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('checkbox', { name: /^Shake/ }).check();
  await page.getByRole('button', { name: 'Back' }).click();
  await startWith(page, {});
  const atFirst = phone.lastVibration(id);
  await roll(page, 1, 2, 3, 4, 6);
  await expect.poll(() => phone.isPlaying(id)).toBe(true);
  await expect(button(page, /^Roll/)).toBeVisible();
  await expect.poll(() => phone.lastVibration(id)).not.toBe(atFirst);
  expect(await page.evaluate(() => window.refused)).toEqual([]);
  const before = phone.lastVibration(id);

  await nextDice(page, 6, 6, 6, 6, 6);
  phone.shakePhone();
  await expect(button(page, 'Yahtzee, worth 50')).toBeVisible();
  await expect.poll(() => phone.lastVibration(id)).not.toBe(before);
});

test('the back button goes where decision 0010 says, and ends nothing', async () => {
  const page = await open();
  const back = phone.pressBack;
  const start = page.getByRole('button', { name: 'Change players' });
  for (const name of ['Settings', 'How to play', 'Statistics']) {
    await page.getByRole('button', { name }).click();
    await expect(start).toBeHidden();
    back();
    await expect(start).toBeVisible();
  }
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'About' }).click();
  await expect(page.getByRole('heading', { name: 'About', level: 1 })).toBeVisible();
  back();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  back();
  await start.click();
  back();
  await expect(start).toBeVisible();

  await startWith(page, {});
  await roll(page, 1, 2, 3, 4, 6);
  await score(page, 'Ones');
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  back();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(shown(page, 'Round 2 of 13')).toBeVisible();
  back();
  await expect(page.getByRole('button', { name: /^Go on/ })).toBeVisible();
  expect(phone.isInFront(id)).toBe(true);

  back();
  await expect.poll(() => phone.isInFront(id)).toBe(false);
  await phone.openApp(id);
  await page.getByRole('button', { name: /^Go on/ }).click();
  await expect(shown(page, 'Round 2 of 13')).toBeVisible();
});

test('the screen stays on in a game, until nothing happens for a while', async () => {
  let page = await phone.openApp(id);
  await page.addInitScript(() => {
    const later = window.setTimeout;
    const minutes = (then: TimerHandler, ms = 0) => later(then, ms > 60_000 ? ms / 50 : ms);
    window.setTimeout = minutes as typeof setTimeout;
  });
  await known(page);
  /** Looking inside the app keeps the screen on by itself, so every look is from the outside. */
  const isOn = async (expected: boolean, timeout: number) => {
    await phone.lookAway(page);
    await expect.poll(() => phone.keepsScreenOn(id), { timeout }).toBe(expected);
  };
  await isOn(false, 3000);
  page = await phone.pageOf(id);
  await startWith(page, {});
  await isOn(true, 3000);
  // Five minutes take six seconds here.
  await isOn(false, 20_000);

  phone.touch();
  await isOn(true, 3000);
  phone.pressBack();
  await isOn(false, 3000);
});

test('a game is still there after the app was killed, and after a restart of the phone', async () => {
  let page = await open();
  await startWith(page, {});
  await roll(page, 1, 2, 3, 4, 6);
  await score(page, 'Ones');
  await shown(page, 'Round 2').first().waitFor();
  phone.kill(id);

  page = await open();
  await page.getByRole('button', { name: /^Go on/ }).click();
  await expect(shown(page, 'Round 2 of 13')).toBeVisible();
  await expect(button(page, /^Roll/)).toBeVisible();
  await roll(page, 6, 6, 6, 5, 5);
  await expect(button(page, 'Full house, worth 25')).toBeVisible();
  await phone.restart();

  page = await phone.openApp(id);
  await page.getByRole('button', { name: /^Go on/ }).click();
  await expect(button(page, 'Full house, worth 25')).toBeVisible();
});

test('a page that crashes comes back with its game', async () => {
  let page = await open();
  await startWith(page, {});
  await roll(page, 6, 6, 6, 5, 5);
  await expect(button(page, 'Full house, worth 25')).toBeVisible();
  phone.crashPage();
  page = await phone.pageOf(id);
  await page.getByRole('button', { name: /^Go on/ }).click();
  await expect(button(page, 'Full house, worth 25')).toBeVisible();
});

/** What is in the bars of Android or behind the camera, of all that can be read or touched. */
const hidden = (page: Page) =>
  page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('div'));
    probe.style.cssText =
      'position: fixed; inset: env(safe-area-inset-top) 0 env(safe-area-inset-bottom)';
    const free = probe.getBoundingClientRect();
    probe.remove();
    const parts = [...document.querySelectorAll('button, h1, h2, p, a')].filter((part) => {
      const { top, bottom, height } = part.getBoundingClientRect();
      // One pixel is only for a screen reader.
      return height > 1 && (top < free.top - 0.5 || bottom > free.bottom + 0.5);
    });
    return {
      above: free.top,
      below: innerHeight - free.bottom,
      parts: parts.map((part) => `${part.ariaLabel ?? part.textContent}`),
    };
  });

test('nothing is behind the bars or the camera, and their icons can be read', async () => {
  phone.setCamera(true);
  try {
    const page = await open();
    const looksRight = async () => {
      const { above, below, parts } = await hidden(page);
      expect(parts).toEqual([]);
      expect(above).toBeGreaterThan(40);
      expect(below).toBeGreaterThan(20);
    };
    for (const theme of ['ember', 'night', 'wine']) {
      await chooseTheme(page, theme);
      await expect.poll(() => phone.hasLightIcons(id)).toBe(theme !== 'ember');
      await looksRight();
    }
    await page.getByRole('button', { name: 'Settings' }).click();
    const last = page.getByRole('button', { name: 'About' });
    await last.evaluate((button) => button.closest('main')?.scrollTo(0, 9999));
    expect((await hidden(page)).parts).not.toContain('About');
    phone.pressBack();
    await startWith(page, {});
    for (const theme of ['wine', 'ember']) {
      await chooseTheme(page, theme);
      await roll(page, 1, 2, 3, 4, 6);
      await expect(button(page, /^Roll/)).toBeVisible();
      await looksRight();
      await page.getByRole('button', { name: 'Menu' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await looksRight();
      phone.pressBack();
    }
  } finally {
    phone.setCamera(false);
  }
});
