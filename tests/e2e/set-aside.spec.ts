import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { button, DEV, knownDice, nextDice, saved, startWith } from './known-dice.ts';

const other = (page: Page) => page.getByRole('button', { name: 'Go on with another game' });
const goOn = (page: Page) => page.getByRole('button', { name: /^Go on Round/ });
const start = (page: Page) => page.getByRole('heading', { name: 'Yahtzee', level: 1 });

type Kept = Record<string, unknown>;

/** The games that are set aside. With `version` it first changes what they say about that. */
const aside = (page: Page, version: number | null = null) =>
  page.evaluate(
    (version) =>
      new Promise<Kept[]>((resolve) => {
        const request = indexedDB.open('games');
        request.onsuccess = () => {
          const writing = request.result.transaction('set-aside', 'readwrite');
          const games = writing.objectStore('set-aside');
          const all = games.getAll();
          const keys = games.getAllKeys();
          keys.onsuccess = () => {
            if (version === null) return;
            for (const [index, game] of all.result.entries()) {
              games.put({ ...game, version }, keys.result[index]);
            }
          };
          writing.oncomplete = () => {
            request.result.close();
            resolve(all.result);
          };
        };
      }),
    version,
  );

/** As if a newer version of the app saved the game that is on. */
const makeNewer = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('games');
        request.onsuccess = () => {
          const writing = request.result.transaction('current', 'readwrite');
          const games = writing.objectStore('current');
          const reading = games.get('game');
          reading.onsuccess = () => games.put({ ...reading.result, version: 2 }, 'game');
          writing.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      }),
  );

test('a game that was set aside comes back after an update, and both games stay', async ({
  page,
}) => {
  await knownDice(page);
  await page.goto('/');
  await startWith(page, { bots: 1 });
  await nextDice(page, 1, 2, 4, 6, 6);
  await button(page, /^Roll/).click();
  await expect(button(page, 'Sixes, worth 12')).toBeVisible();
  const first = (await saved(page)).game;
  await makeNewer(page);

  await page.goto('about:blank');
  await page.goto('/');
  await expect(page.getByText('a game from a newer version')).toBeVisible();
  await expect(other(page)).toHaveCount(0);
  await startWith(page, { people: 2 });
  await nextDice(page, 3, 3, 3, 3, 1);
  await button(page, /^Roll/).click();
  await expect(button(page, 'Threes, worth 12')).toBeVisible();
  const second = (await saved(page)).game;
  await page.reload();
  await page.goBack();
  await expect(goOn(page)).toBeVisible();
  // It still cannot be read.
  await expect(other(page)).toHaveCount(0);
  expect(await aside(page)).toEqual([{ ...first, version: 2 }]);

  await aside(page, 1);
  await page.reload();
  await expect(other(page)).toHaveAccessibleName(
    'Go on with another game You, Bot Dot Round 1 of 13',
  );
  expect((await saved(page)).game).toEqual(second);
  await other(page).click();
  await expect(button(page, 'Sixes, worth 12')).toBeVisible();
  expect((await saved(page)).game).toEqual(first);
  expect(await aside(page)).toEqual([second]);

  await page.goBack();
  await expect(other(page)).toContainText('Player 1, Player 2');
  await other(page).click();
  await expect(button(page, 'Threes, worth 12')).toBeVisible();
  expect((await saved(page)).game).toEqual(second);
  expect(await aside(page)).toEqual([first]);

  // Ending the game that is on says nothing about the other one.
  await page.goBack();
  await page.getByRole('button', { name: /^New game/ }).click();
  await page.getByRole('button', { name: 'End it and start new' }).click();
  await expect(button(page, 'Roll')).toBeVisible();
  await page.goBack();
  await expect(other(page)).toContainText('You, Bot Dot');
});

test('when another tab took the game, the start shows what is there', async ({ page, context }) => {
  await page.goto('/');
  await startWith(page, { bots: 1 });
  await makeNewer(page);
  await page.goto('about:blank');
  await page.goto('/');
  await page.getByRole('button', { name: /^Play/ }).click();
  await expect(button(page, 'Roll')).toBeVisible();
  await aside(page, 1);
  await page.goBack();
  await page.reload();
  const tab = await context.newPage();
  await tab.goto('/');
  await other(tab).click();
  await expect(button(tab, 'Roll')).toBeVisible();
  const now = (await saved(tab)).game;

  await other(page).click();
  await expect(goOn(page)).toBeVisible();
  await expect(start(page)).toBeVisible();
  expect((await saved(page)).game).toEqual(now);
});

test('when the games cannot change places, it says so and tries again', async ({ page }) => {
  await page.goto(`${DEV}?page=start&aside=turn&goOn=no-storage`);
  await other(page).click();
  await expect(page.getByRole('heading', { name: 'Cannot save' })).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText(/Round \d+ of 13/).first()).toBeVisible();
  await expect(start(page)).toHaveCount(0);
});

for (const theme of ['ember', 'wine']) {
  test(`on a small phone another game leaves room for everything on the start in ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto(`${DEV}?page=start&case=turn&aside=turn&theme=${theme}`);
    for (const name of [/^Go on Round/, /^Go on with/, /^New game/, 'How to play']) {
      await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    }
  });
}
