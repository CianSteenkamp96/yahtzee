import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { button, DEV, knownDice, nextDice, saved, startWith } from './known-dice.ts';

/** Every look plays the same game. The app cannot choose one before issue #8. */
const LOOKS = { Studio: '/', Lounge: `${DEV}?real&theme=wine` };

/** Dice, the row, and the points that the button must say. Worked out by hand from docs/rules.md. */
type Turn = [dice: number[], row: string, points: string];
/** 76 above and 35 for that, 190 below, and two extra Yahtzees: 501. */
const FIRST: Turn[] = [
  [[5, 5, 5, 5, 5], 'Yahtzee', '50'],
  [[5, 5, 5, 5, 5], 'Fives', '25 + 100'],
  [[5, 5, 5, 5, 5], 'Small straight', '30 + 100'],
  [[6, 6, 6, 6, 1], 'Sixes', '24'],
  [[4, 4, 4, 4, 1], 'Fours', '16'],
  [[1, 2, 3, 4, 6], 'Ones', '1'],
  [[2, 2, 3, 4, 6], 'Twos', '4'],
  [[3, 3, 1, 2, 6], 'Threes', '6'],
  [[2, 2, 2, 3, 4], 'Three of a kind', '13'],
  [[3, 3, 3, 3, 1], 'Four of a kind', '13'],
  [[2, 2, 3, 3, 3], 'Full house', '25'],
  [[1, 2, 3, 4, 5], 'Large straight', '40'],
  [[1, 2, 4, 6, 6], 'Chance', '19'],
];
/** After a first turn with 24 in Sixes this gives 56 more: 80. */
const SECOND: Turn[] = [
  ['Ones', '1'],
  ['Twos', '2'],
  ['Threes', '3'],
  ['Fours', '4'],
  ['Fives', '0'],
  ['Small straight', '30'],
  ['Large straight', '0'],
  ['Three of a kind', '0'],
  ['Four of a kind', '0'],
  ['Full house', '0'],
  ['Yahtzee', '0'],
  ['Chance', '16'],
].map(([row, points]) => [[1, 2, 3, 4, 6], row, points] as Turn);

async function play(page: Page, [dice, row, points]: Turn) {
  await nextDice(page, ...dice);
  await button(page, /^Roll/).click();
  await button(page, new RegExp(`^${row}, worth`)).click();
  await button(page, `Score ${points}`).click();
}

/** What people see, without what only a screen reader gets. */
const shown = (page: Page, text: string | RegExp) => page.getByRole('main').getByText(text);
const name = (page: Page) => page.getByRole('heading', { level: 1 });

for (const [look, address] of Object.entries(LOOKS)) {
  test(`two people and a bot play a whole game in ${look}`, async ({ page }) => {
    test.setTimeout(90_000);
    await knownDice(page);
    await page.goto(address);
    await startWith(page, { people: 2, bots: 1, savedRolls: true });

    for (let round = 0; round < 13; round++) {
      await expect(shown(page, `Round ${round + 1} of 13`)).toBeVisible();
      await expect(name(page)).toContainText('Player 1');
      if (round > 0) await expect(shown(page, /Pass the phone to\s*Player 1/)).toBeVisible();
      await play(page, FIRST[round] as Turn);

      await expect(shown(page, /(Pass the phone to|first turn is for)\s*Player 2/)).toBeVisible();
      if (round === 0) {
        // Holds two dice, lets them go, and holds them again. Then three sixes more in two rolls.
        await nextDice(page, 6, 6, 1, 2, 3, 6, 6, 1, 2);
        await button(page, /^Roll/).click();
        const [first, second] = [/^Die 1/, /^Die 2/].map((die) => button(page, die));
        for (const die of [first, second, first, first]) await die?.click();
        await button(page, /^Roll/).click();
        for (const die of [/^Die 3/, /^Die 4/]) await button(page, die).click();
        await button(page, /^Roll/).click();
        await button(page, 'Sixes, worth 24').click();
        await button(page, 'Score 24').click();
      } else if (round === 2) {
        // Two rolls were saved in the turn before. This turn needs one of them.
        await nextDice(page, ...Array(15).fill(1));
        for (let roll = 0; roll < 3; roll++) await button(page, /^Roll/).click();
        await expect(shown(page, '2 saved')).toBeVisible();
        await nextDice(page, 1, 2, 3, 4, 6);
        await button(page, 'Use saved roll').click();
        await expect(shown(page, '1 saved')).toBeVisible();
        await button(page, 'Twos, worth 2').click();
        await button(page, 'Score 2').click();
      } else {
        await play(page, SECOND[round - 1] as Turn);
      }
    }

    await expect(name(page)).toHaveText('Player 1 wins');
    await expect(name(page)).toBeFocused();
    await expect(shown(page, '501 points')).toBeVisible();
    const row = (title: string) => page.getByRole('row', { name: title }).getByRole('cell');
    await expect(row('Bonus').first()).toHaveText('35');
    await expect(row('Extra Yahtzees').first()).toHaveText('200');
    await expect(row('Total').first()).toHaveText('501');
    await expect(row('Total').nth(1)).toHaveText('80');

    const before = await saved(page);
    expect(before.finished).toBe(1);
    expect(before.game.you).toBeNull();
    await page.reload();
    await expect(name(page)).toHaveText('Player 1 wins');
    await page.getByRole('button', { name: 'Same game again' }).click();
    await expect(shown(page, 'Round 1 of 13')).toBeVisible();
    await expect(shown(page, '0 saved')).toBeVisible();
    const again = await saved(page);
    expect(again.finished).toBe(1);
    expect(again.game).toMatchObject({ seats: before.game.seats, you: null, finishedAt: null });
  });
}

test('the phone goes round a table of five people and a bot', async ({ page }) => {
  await knownDice(page);
  await page.goto('/');
  await startWith(page, { people: 5, bots: 1 });
  for (let person = 1; person <= 5; person++) {
    await expect(name(page)).toContainText(`Player ${person}`);
    await play(page, [[1, 2, 4, 6, 6], 'Chance', '19']);
  }
  await expect(shown(page, /Pass the phone to\s*Player 1/)).toBeVisible();
  await expect(shown(page, 'Round 2 of 13')).toBeVisible();
});

test('one person plays a whole game with only the keyboard', async ({ page }) => {
  test.setTimeout(60_000);
  await knownDice(page);
  await page.goto('/');
  await startWith(page, {});
  const press = async (label: string | RegExp) => {
    const wanted = button(page, label);
    await expect(wanted).toBeVisible();
    for (let tabs = 0; tabs < 40; tabs++) {
      if (await wanted.evaluate((element) => element === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(wanted).toBeFocused();
    await page.keyboard.press('Enter');
  };
  for (const [dice, row, points] of FIRST) {
    await nextDice(page, ...dice);
    await press(/^Roll/);
    await press(new RegExp(`^${row}, worth`));
    await press(`Score ${points}`);
  }
  await expect(name(page)).toHaveText('501');
  expect((await saved(page)).game.you).toBe(0);
});

test('a double tap on the score does not make the next bot hurry', async ({ page }) => {
  await page.goto('/');
  await startWith(page, { bots: 1 });
  await button(page, /^Roll/).click();
  await button(page, /^Chance, worth/).click();
  await button(page, /^Score/).dblclick();
  await expect(shown(page, 'You scored')).toBeVisible();
  await expect(button(page, 'Faster')).toBeVisible();
  await expect(shown(page, 'Hurrying')).toHaveCount(0);
  await button(page, 'Faster').click();
  await expect(shown(page, 'Your turn')).toBeVisible();
});

test('a screen reader hears the dice only when they lie still', async ({ page }) => {
  await page.goto('/');
  await startWith(page, {});
  await expect(shown(page, 'Round 1 of 13')).toBeVisible();
  await page.evaluate(() => {
    const heard: unknown[] = [];
    Object.assign(window, { heard });
    new MutationObserver(() => {
      const text = document.querySelector('[role=status]')?.textContent;
      heard.push({ text, moving: document.querySelectorAll('.die-moving').length });
    }).observe(document.querySelector('[role=status]') as Node, { childList: true, subtree: true });
  });
  await button(page, /^Roll/).click();
  await expect(page.locator('.die-moving')).toHaveCount(5);
  await expect(page.getByRole('status')).toHaveText(/^(\d, ){4}\d\..*2 rolls left$/);
  const heard = await page.evaluate(() => (window as unknown as { heard: unknown[] }).heard);
  expect(heard).toEqual([{ text: expect.stringContaining('2 rolls left'), moving: 0 }]);
});

test('bots wait while you look at the start, and the game goes on from there', async ({ page }) => {
  await knownDice(page);
  await page.goto('/');
  await startWith(page, { bots: 1 });
  await nextDice(page, 1, 2, 4, 6, 6);
  await button(page, /^Roll/).click();
  await button(page, /^Chance, worth/).click();
  await button(page, 'Score 19').click();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(shown(page, 'A game is on')).toBeVisible();
  const { step } = (await saved(page)).game;
  await page.waitForTimeout(500);
  expect((await saved(page)).game.step).toBe(step);
  await page.getByRole('button', { name: 'Go on' }).click();
  await expect(
    page
      .getByText(/You\s*19/)
      .or(page.getByText('Your turn'))
      .first(),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Start new' }).click();
  await expect(shown(page, 'Round 1 of 13')).toBeVisible();
});

test('a game that went on in another tab can come back', async ({ page, context }) => {
  await page.goto('/');
  await startWith(page, {});
  const other = await context.newPage();
  await other.goto('/');
  await button(other, /^Roll/).click();
  await button(other, /^Chance, worth/).click();
  await button(other, /^Score/).click();
  await expect(other.getByText('Round 2 of 13')).toBeVisible();
  await button(page, /^Roll/).click();
  await expect(shown(page, 'This game went on in another tab.')).toBeVisible();
  await button(page, 'Go on here').click();
  await expect(shown(page, 'Round 2 of 13')).toBeVisible();
});
