import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { SavedGame } from '../../src/session/index.ts';
import { savedGames } from '../../src/ui/stats/testing.ts';
import { button, knownDice, nextDice, saved, startWith } from './known-dice.ts';

const tap = (page: Page, name: string) => page.getByRole('button', { name }).click();
const title = (page: Page) => page.getByRole('heading', { level: 1 });
/** A line with a name and its value, or a row of a table. */
const line = (page: Page, name: string) =>
  page
    .locator('dl > div')
    .filter({ has: page.getByText(name, { exact: true }) })
    .getByRole('definition');
const row = (page: Page, name: string) => page.getByRole('row', { name }).getByRole('cell');
const highest = (page: Page) => page.getByText(/^Highest/).locator('..');

/** Opens the app with these finished games on the device. */
async function openWith(page: Page, games: readonly SavedGame[]) {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Statistics' })).toBeVisible();
  await page.evaluate(
    (games) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('games');
        request.onsuccess = () => {
          const transaction = request.result.transaction('finished', 'readwrite');
          for (const game of games) transaction.objectStore('finished').put(game);
          transaction.onabort = reject;
          transaction.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      }),
    games,
  );
}

/** Dice, and the row that they go to. */
const TURNS: [dice: number[], row: string][] = [
  [[4, 4, 4, 4, 4], 'Yahtzee'],
  [[1, 1, 2, 3, 6], 'Ones'],
  [[1, 2, 2, 3, 6], 'Twos'],
  [[1, 2, 3, 3, 6], 'Threes'],
  [[1, 2, 3, 4, 6], 'Fours'],
  [[1, 2, 3, 5, 6], 'Fives'],
  [[6, 6, 6, 6, 1], 'Sixes'],
  [[1, 2, 3, 5, 6], 'Three of a kind'],
  [[1, 2, 3, 5, 6], 'Four of a kind'],
  [[1, 2, 3, 5, 6], 'Full house'],
  [[1, 2, 3, 4, 6], 'Small straight'],
  [[1, 2, 3, 5, 6], 'Large straight'],
  [[1, 2, 3, 5, 6], 'Chance'],
];
/** 2 + 4 + 6 + 4 + 5 + 24, then 30, 50 and 17. */
const TOTAL = 142;

async function playAlone(page: Page, turns = TURNS) {
  for (const [dice, name] of turns) {
    await nextDice(page, ...dice);
    await button(page, /^Roll/).click();
    await button(page, new RegExp(`^${name}, worth`)).click();
    await button(page, /^Score/).click();
  }
}

test('a game that was just played is in the statistics, and back goes to its end', async ({
  page,
}) => {
  await knownDice(page);
  await page.goto('/');
  await startWith(page, {});
  await playAlone(page);
  await expect(title(page)).toHaveText(`${TOTAL}`);

  await tap(page, 'Statistics');
  await expect(title(page)).toHaveText('Statistics');
  await expect(title(page)).toBeFocused();
  await expect(highest(page)).toHaveText(`${TOTAL} Highest score`);
  await expect(line(page, 'Played')).toHaveText('1');
  await expect(page.getByRole('listitem').filter({ hasText: 'Alone' })).toContainText('1 game');
  await expect(line(page, 'Yahtzees')).toHaveText('1');
  await expect(row(page, 'Sixes')).toHaveText(['24.0', '0%']);
  await expect(row(page, 'Full house')).toHaveText(['0.0', '100%']);
  // 65 dice. The sixes: none, then one in each turn, but four in one.
  await expect(page.getByRole('listitem').filter({ hasText: /^6:/ })).toContainText('23.1%');
  // There is nobody to beat, no trend yet and nothing to choose.
  await expect(page.getByText('Against others')).toHaveCount(0);
  await expect(page.getByRole('figure')).toHaveCount(0);
  await expect(page.getByRole('radio')).toHaveCount(0);

  await tap(page, 'Back');
  await expect(title(page)).toHaveText(`${TOTAL}`);
  await page.goBack();
  await tap(page, 'Statistics');
  await expect(line(page, 'Played')).toHaveText('1');
  await page.goBack();
  await expect(title(page)).toHaveText('Yahtzee');
});

test('a full storage at the last score says so and loses no game, old or new', async ({ page }) => {
  await knownDice(page);
  await openWith(page, savedGames({ count: 3, kind: 'without' }));
  await startWith(page, {});
  await playAlone(page, TURNS.slice(0, -1));
  await nextDice(page, 1, 2, 3, 5, 6);
  await button(page, /^Roll/).click();
  await button(page, /^Chance, worth/).click();
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
    Object.assign(window, {
      makeRoom() {
        IDBObjectStore.prototype.put = put;
      },
    });
  });
  await button(page, /^Score/).click();
  await expect(page.getByText('Cannot save').first()).toBeVisible();
  expect((await saved(page)).finished).toBe(3);

  // The older games can still be looked at, and the last score waits.
  await page.goBack();
  await tap(page, 'Statistics');
  await expect(line(page, 'Played')).toHaveText('3');
  await page.evaluate(() => (window as unknown as { makeRoom(): void }).makeRoom());
  await page.goBack();
  await tap(page, 'Go on');
  await expect(title(page)).toHaveText(`${TOTAL}`);
  await tap(page, 'Statistics');
  await expect(line(page, 'Played')).toHaveText('4');
  expect((await saved(page)).finished).toBe(4);
});

test('with and without saved rolls are never one score, and can be chosen', async ({ page }) => {
  await openWith(page, savedGames());
  await tap(page, 'Statistics');
  const played = async () => Number(await line(page, 'Played').innerText());
  const list = page.getByRole('list', { name: /^Scores of the last games/ });
  await expect(highest(page)).toHaveText([
    /^\d+ Highest without saved rolls$/,
    /^\d+ Highest with saved rolls$/,
  ]);
  expect(await played()).toBe(60);
  await expect(page.getByText(/^Average of these/)).toHaveCount(0);
  await expect(list.getByRole('listitem')).toHaveCount(20);
  await expect(list.getByRole('listitem').last()).toHaveText(
    /^\d+, (won|lost|alone), 27 Dec 2026, without saved rolls$/,
  );

  for (const [name, games] of [
    ['With', 20],
    ['Without', 40],
  ] as const) {
    await page.getByRole('radio', { name: `${name} saved rolls` }).check();
    await expect(highest(page)).toHaveCount(1);
    await expect(highest(page)).toContainText(`Highest ${name.toLowerCase()} saved rolls`);
    expect(await played()).toBe(games);
    await expect(page.getByText(/^Average of these/)).toBeVisible();
    await expect(page.locator('.last-games-key')).toContainText(`${name} saved rolls`);
    await expect(
      list.getByRole('listitem').filter({ hasText: `, ${name.toLowerCase()} saved` }),
    ).toHaveCount(20);
  }
  await page.getByRole('radio', { name: 'Without saved rolls' }).press('ArrowLeft');
  await expect(page.getByRole('radio', { name: 'All games' })).toBeChecked();
  expect(await played()).toBe(60);
});

test('the graph names the kind when the last games are all of one and older ones are not', async ({
  page,
}) => {
  const old = savedGames({ count: 60 }).slice(1, 2);
  expect(old[0]?.state.withSavedRolls).toBe(true);
  await openWith(page, [...old, ...savedGames({ count: 30, kind: 'without' }).slice(5)]);
  await tap(page, 'Statistics');
  await expect(page.getByRole('radio', { name: 'All games' })).toBeChecked();
  await expect(highest(page)).toHaveCount(2);
  const key = page.locator('.last-games-key');
  await expect(key).toContainText('Without saved rolls');
  await expect(key).not.toContainText('With saved rolls');
  await expect(page.locator('.last-games-open')).toHaveCount(0);
});

test('without games there is a friendly page, and a game can start from it', async ({ page }) => {
  await page.goto('/');
  await tap(page, 'Statistics');
  await expect(page.getByText('Nothing to count yet')).toBeVisible();
  await tap(page, 'Start a game');
  await expect(title(page)).toHaveText('New game');
  await page.goBack();
  await expect(title(page)).toHaveText('Yahtzee');
});

test('games for nobody and games that cannot be read do not count, and it says so', async ({
  page,
}) => {
  const [first, second] = savedGames({ count: 2 }).map((game) => ({ ...game, you: null }));
  if (!first || !second) throw new Error('No games');
  await openWith(page, [first, { ...second, version: 9 as 1 }]);
  await tap(page, 'Statistics');
  await expect(page.getByText('The games so far had statistics for nobody')).toBeVisible();
  await expect(page.getByText('1 game cannot be read by this version')).toBeVisible();
});

test('when no game can be read, it says that they are kept', async ({ page }) => {
  await openWith(
    page,
    savedGames({ count: 2 }).map((game) => ({ ...game, version: 9 as 1 })),
  );
  await tap(page, 'Statistics');
  await expect(page.getByText('This version cannot read your games')).toBeVisible();
  await expect(page.getByText('2 games are kept on this device')).toBeVisible();
  await expect(page.getByText('Nothing to count yet')).toHaveCount(0);
});

test('a storage that cannot be read says so, and works again later', async ({ page }) => {
  await openWith(page, savedGames({ count: 2 }));
  await page.evaluate(() => {
    const { getAll } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.getAll = () => {
      IDBObjectStore.prototype.getAll = getAll;
      throw new DOMException('Broken', 'UnknownError');
    };
  });
  // It tries twice by itself, so the first time it only takes longer.
  await tap(page, 'Statistics');
  await expect(line(page, 'Played')).toHaveText('2');
  await page.goBack();
  await page.evaluate(() => {
    const { getAll } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.getAll = () => {
      throw new DOMException('Broken', 'UnknownError');
    };
    Object.assign(window, {
      repair() {
        IDBObjectStore.prototype.getAll = getAll;
      },
    });
  });
  await tap(page, 'Statistics');
  await expect(page.getByRole('alert')).toContainText('Your games cannot be read now');
  await page.evaluate(() => (window as unknown as { repair(): void }).repair());
  await tap(page, 'Try again');
  await expect(line(page, 'Played')).toHaveText('2');
});

for (const [theme, font] of [
  ['ember', /Geist/],
  ['wine', /Outfit/],
] as const) {
  test(`on a laptop the keyboard scrolls the numbers at once, and the graph stays, in ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(
      (theme) => localStorage.setItem('settings', JSON.stringify({ version: 1, theme })),
      theme,
    );
    await openWith(page, savedGames());
    await tap(page, 'Statistics');
    await expect(page.getByRole('main')).toHaveCSS('font-family', font);
    await expect(title(page)).toBeFocused();
    const first = page.getByRole('heading', { name: 'Scores', exact: true });
    const last = page.getByText('Used in a game, on average');
    await expect(first).toBeInViewport();
    await expect(last).not.toBeInViewport();

    await page.keyboard.press('End');
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(first).not.toBeInViewport();
    for (const part of [
      page.getByRole('button', { name: 'Back' }),
      title(page),
      page.getByRole('group').first(),
      page.getByRole('figure'),
    ]) {
      await expect(part).toBeInViewport({ ratio: 1 });
    }

    await page.keyboard.press('Home');
    await expect(first).toBeInViewport({ ratio: 1 });
  });
}

test('5,000 games are counted quickly', async ({ page }) => {
  await openWith(page, savedGames({ count: 5000 }));
  const start = Date.now();
  await tap(page, 'Statistics');
  await expect(line(page, 'Played')).toHaveText('5,000');
  // About half a second on a computer. This leaves room for a busy one.
  expect(Date.now() - start).toBeLessThan(5000);
});
