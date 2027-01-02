import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { button, chooseTheme, knownDice, nextDice, saved, startWith } from '../e2e/known-dice.ts';
import { outOfView, unreadable } from '../e2e/large-text.ts';
import * as phone from './phone.ts';

/** What only the Android app has, and the browser tests cannot see. The rest is tested in `tests/e2e/`. */

declare global {
  interface Window {
    /** What the page tried to load and may not. */
    refused: string[];
    /** How many knocks of a die on the table were put in the sound so far. */
    knocks: number;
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
    window.knocks = 0;
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...when) {
      window.knocks++;
      return start.apply(this, when);
    };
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

const ROWS = ['Ones', 'Twos', 'Threes', 'Fours', 'Fives', 'Sixes', 'Three of a kind'].concat([
  'Four of a kind',
  'Full house',
  'Small straight',
  'Large straight',
  'Yahtzee',
  'Chance',
]);
/** Every turn is 1, 2, 3, 4, 5. */
async function playToTheEnd(page: Page) {
  for (const [round, row] of ROWS.entries()) {
    await expect(shown(page, `Round ${round + 1} of 13`)).toBeVisible();
    await roll(page, 1, 2, 3, 4, 5);
    await score(page, row);
  }
}

test('a whole game against a bot works without a connection', async () => {
  phone.setOffline(true);
  try {
    const page = await open();
    await expect.poll(phone.isOffline).toBe(true);
    const workers = await page.evaluate(() => navigator.serviceWorker.getRegistrations());
    expect(workers).toEqual([]);
    await startWith(page, { bots: 1 });
    await playToTheEnd(page);
    // 15 above, 30 and 40 for the straights, and 15 for Chance.
    await expect(page.getByRole('row', { name: 'Total' }).getByRole('cell').first()).toHaveText(
      '100',
    );
    expect((await saved(page)).finished).toBe(1);
    phone.pressBack();
    await expect(page.getByRole('button', { name: 'Change players' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Go on/ })).toBeHidden();
  } finally {
    phone.setOffline(false);
  }
});

test('a throw is heard and felt, and shaking the phone rolls', async () => {
  const page = await open();
  // The image of Android 14 says that it has a mouse. Then the app does not vibrate, and offers no shaking.
  const hasFinger = phone.android() > 34;
  if (hasFinger) {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('checkbox', { name: /^Shake/ }).check();
    await page.getByRole('button', { name: 'Back' }).click();
  }
  await startWith(page, {});
  const atFirst = phone.lastVibration(id);
  expect(await page.evaluate(() => window.knocks)).toBe(0);
  await roll(page, 1, 2, 3, 4, 6);
  // Android only knows that the app has its speaker open, and not what comes out. So the page is asked too.
  await expect.poll(() => page.evaluate(() => window.knocks)).toBeGreaterThan(4);
  await expect.poll(() => phone.isPlaying(id)).toBe(true);
  await expect(button(page, /^Roll/)).toBeVisible();
  expect(await page.evaluate(() => window.refused)).toEqual([]);
  if (!hasFinger) return;
  await expect.poll(() => phone.lastVibration(id)).not.toBe(atFirst);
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
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'All scorecards' }).last().click();
  await expect(page.getByRole('dialog', { name: 'All scorecards' })).toBeVisible();
  back();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(shown(page, 'Round 2 of 13')).toBeVisible();
  back();
  await expect(page.getByRole('button', { name: /^Go on/ })).toBeVisible();
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByRole('dialog', { name: /^End the game/ })).toBeVisible();
  back();
  await expect(page.getByRole('dialog')).toBeHidden();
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
  await phone.crashPage();
  page = await phone.pageOf(id);
  await page.getByRole('button', { name: /^Go on/ }).click();
  await expect(button(page, 'Full house, worth 25')).toBeVisible();
});

test('a page that crashes again at once does not go round for ever', async () => {
  let page = await open();
  await startWith(page, {});
  await roll(page, 6, 6, 6, 5, 5);
  await expect(button(page, 'Full house, worth 25')).toBeVisible();
  await phone.crashPage();
  await phone.pageOf(id);
  await phone.crashPage();
  await expect.poll(() => phone.isRunning(id)).toBe(false);

  page = await phone.openApp(id);
  await page.getByRole('button', { name: /^Go on/ }).click();
  await expect(button(page, 'Full house, worth 25')).toBeVisible();
});

/** Everything on the page with statistics. */
async function statistics(page: Page) {
  await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(page.getByText(/^Highest/).first()).toBeVisible();
  const text = await page.getByRole('main').innerText();
  phone.pressBack();
  return text;
}
/** Calls `GameFilesPlugin.java` as the app does. */
const askFiles = (page: Page, method: string, options: object = {}) =>
  page.evaluate(
    ([method, options]) =>
      (
        window as unknown as {
          Capacitor: { nativePromise(...call: unknown[]): Promise<Record<string, unknown>> };
        }
      ).Capacitor.nativePromise('GameFiles', method, options),
    [method, options] as const,
  );
const textsOf = async (page: Page, names: readonly string[]) =>
  (await askFiles(page, 'read', { names })).texts as (string | null)[];

test('finished games come back when Android deleted the storage of the page, and are not copied twice', async () => {
  let page = await open();
  await startWith(page, { bots: 1 });
  await playToTheEnd(page);
  await expect
    .poll(() => phone.gamesOf(id))
    .toEqual([expect.stringMatching(/^[0-9a-f]{32}\.json$/)]);
  phone.pressBack();
  const before = await statistics(page);
  const [file = ''] = phone.gamesOf(id);
  const damaged = { name: 'damaged', text: '{"version":1,"id":"dam' };
  const newer = { name: 'newer', text: '{"version":2,"id":"newer"}' };
  const games = [damaged, newer, { name: '../outside', text: 'x' }];
  expect(await askFiles(page, 'add', { games })).toEqual({ failed: ['../outside'] });

  phone.kill(id);
  phone.shell(`su 0 rm -rf /data/user/0/${id}/app_webview`);
  page = await phone.openApp(id);
  await expect(page.getByRole('button', { name: /^Go on/ })).toBeHidden();
  const line = '1 game cannot be read by this version. Nothing is removed.';
  const after = await statistics(page);
  expect(after).toContain(line);
  expect(after.replace(line, '').trim()).toBe(before.trim());
  expect((await saved(page)).finished).toBe(2);
  expect(phone.gamesOf(id).sort()).toEqual([file, 'damaged.json', 'newer.json'].sort());
  expect(await textsOf(page, ['damaged', 'newer'])).toEqual([damaged.text, newer.text]);

  page = await phone.openApp(id);
  expect(await statistics(page)).toBe(after);
});

test('an app that is killed while it copies has only whole games, and goes on with the rest', async () => {
  let page = await phone.openApp(id);
  const game = JSON.parse(readFileSync('src/session/version-1-finished.json', 'utf8'));
  const names = Array.from({ length: 1500 }, (_, index) => `game-${index}`);
  await page.evaluate(
    ([game, names]) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('games');
        request.onsuccess = () => {
          const change = request.result.transaction('finished', 'readwrite');
          for (const id of names) change.objectStore('finished').put({ ...game, id });
          change.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      }),
    [game, names] as const,
  );
  phone.kill(id);
  phone.shell(`am start -n ${id}/${phone.ACTIVITY}`);
  // In one go on the phone, because each question from here takes long.
  const folder = `/data/user/0/${id}/no_backup/games`;
  phone.shell(
    `su 0 sh -c 'while [ ! -e ${folder}/game-250.json ] && [ ! -e ${folder}/game-99.json ]; do :; done; am force-stop ${id}'`,
  );
  const first = phone.gamesOf(id).filter((file) => file.endsWith('.json'));
  expect(first.length).toBeGreaterThan(0);
  expect(first.length).toBeLessThan(names.length);

  page = await phone.openApp(id);
  await expect
    .poll(() => phone.gamesOf(id).filter((file) => file.endsWith('.json')).length, {
      timeout: 60_000,
    })
    .toBe(names.length);
  for (let from = 0; from < names.length; from += 100) {
    const part = names.slice(from, from + 100);
    const texts = await textsOf(page, part);
    expect(texts.map((text) => JSON.parse(text ?? 'null'))).toEqual(
      part.map((id) => ({ ...game, id })),
    );
  }
  expect(phone.gamesOf(id).filter((file) => file.endsWith('.new'))).toEqual([]);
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
  test.skip(
    phone.android() < 35,
    'The WebView in an older image is too old for this, see the next test',
  );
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

test('with an older WebView the bars have the colour of the floor, also after a change of Android', async () => {
  const page = await phone.openApp(id);
  // Without this word Capacitor keeps the page out of the bars, as it does for a WebView before 140.
  await page.addInitScript(() =>
    new MutationObserver(() => {
      const view = document.querySelector('meta[name=viewport]');
      if (view?.getAttribute('content')?.includes('cover'))
        view.setAttribute('content', 'width=device-width');
    }).observe(document, { childList: true, subtree: true }),
  );
  await known(page);
  const bar = () => phone.colourAt(500, 20);
  const floor = () =>
    page.evaluate(() => document.querySelector('meta[name=theme-color]')?.getAttribute('content'));
  try {
    for (const theme of ['ember', 'wine']) {
      await chooseTheme(page, theme);
      await expect.poll(bar).toBe(await floor());
    }
    expect(await page.evaluate(() => document.body.getBoundingClientRect().height)).toBeLessThan(
      await page.evaluate(() => screen.height - 60),
    );
    phone.setNight(true);
    // Long enough for Capacitor to put its own colour back.
    await page.waitForTimeout(2000);
    expect(bar()).toBe(await floor());
  } finally {
    phone.setNight(false);
  }
});

test('with the largest text of Android everything can be read on a narrow phone', async () => {
  test.setTimeout(240_000);
  phone.setText(2);
  try {
    const page = await open();
    expect(await page.evaluate(() => innerWidth)).toBe(360);
    const size = await page.evaluate(() => {
      const probe = document.body.appendChild(document.createElement('p'));
      probe.style.cssText = 'font-size: 100px; width: max-content';
      const size = Number.parseFloat(getComputedStyle(probe).fontSize);
      probe.remove();
      return size;
    });
    expect(size).toBeCloseTo(200);
    await expect(page.locator('.large-text')).toHaveCount(1);
    for (const name of ['Settings', 'How to play', 'Statistics', 'Change players']) {
      expect.soft(await unreadable(page), 'the start').toEqual([]);
      await page.getByRole('button', { name }).click();
      await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
      expect.soft(await unreadable(page), name).toEqual([]);
      phone.pressBack();
      await expect(page.getByRole('button', { name: 'Change players' })).toBeVisible();
    }
    await startWith(page, { people: 2 });
    for (const [theme, dice, row] of [
      ['ember', '.studio-area', 'Yahtzee'],
      ['wine', '.lounge-table', 'Chance'],
    ] as const) {
      await chooseTheme(page, theme);
      await roll(page, 6, 6, 6, 6, 6);
      await expect(button(page, /^Sixes, worth 30/)).toBeVisible();
      expect.soft(await unreadable(page), `a turn in ${theme}`).toEqual([]);
      // Someone who scrolled down to the last row sees who is next, and the dice.
      await score(page, row);
      for (const part of ['main h1', dice]) {
        await expect.poll(() => outOfView(page, part), `${part} in ${theme}`).toBe(0);
      }
      const inBars = (await hidden(page)).parts;
      expect(inBars.filter((part) => /^Roll/.test(part))).toEqual([]);
      await page.getByRole('button', { name: 'Menu' }).click();
      expect.soft(await unreadable(page), `the menu in ${theme}`).toEqual([]);
      await page.getByRole('button', { name: 'All scorecards', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'All scorecards' })).toBeVisible();
      expect.soft(await unreadable(page), `all scorecards in ${theme}`).toEqual([]);
      phone.pressBack();
      await expect(page.getByRole('dialog')).toBeHidden();
    }
  } finally {
    phone.setText(1);
  }
});
