import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { button, knownDice, nextDice, saved, startWith } from './known-dice.ts';

const tap = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).click();
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const seats = async (page: Page) =>
  ((await saved(page)).game.seats as { name: string }[]).map(({ name }) => name);
const colour = (page: Page, variable: string) =>
  page
    .locator('.app')
    .evaluate((app, name) => getComputedStyle(app).getPropertyValue(name), variable);

test('the same game as last time is one tap', async ({ page }) => {
  await knownDice(page);
  await page.goto('/');
  await tap(page, 'Change players');
  await page.getByRole('textbox', { name: 'Name of player 1' }).fill('Anna');
  await tap(page, 'Add a person');
  await page.getByRole('textbox', { name: 'Name of player 3' }).fill('Ben');
  await tap(page, 'Move Ben up');
  await page.getByRole('combobox', { name: 'Level of Dot' }).selectOption('Hard');
  await page.getByRole('combobox', { name: 'Statistics for' }).selectOption('Ben');
  await page.getByRole('checkbox', { name: 'Saved rolls' }).check();
  await tap(page, 'Start');
  await expect(title(page)).toContainText('Anna');
  const first = (await saved(page)).game;
  expect(first).toMatchObject({
    seats: [
      { kind: 'person', name: 'Anna' },
      { kind: 'person', name: 'Ben' },
      { kind: 'bot', name: 'Dot', level: 'hard' },
    ],
    you: 1,
  });

  await page.goto('about:blank');
  await page.goto('/');
  const again = page.getByRole('button', { name: 'New game' });
  await expect(again).toContainText('Saved rolls. Statistics for Ben');
  await again.click();
  await tap(page, 'End it and start new');
  await expect(title(page)).toContainText('Anna');
  const second = (await saved(page)).game;
  expect(second.id).not.toBe(first.id);
  expect(second).toMatchObject({ seats: first.seats, you: 1, state: { withSavedRolls: true } });
});

test('back never ends a game, and it goes on with the same dice', async ({ page }) => {
  await knownDice(page);
  await page.goto('/');
  await startWith(page, {});
  await nextDice(page, 1, 2, 4, 6, 6);
  await button(page, /^Roll/).click();
  await button(page, /^Die 5/).click();
  await expect(button(page, 'Sixes, worth 12')).toBeVisible();
  const { id, step } = (await saved(page)).game;

  await page.goBack();
  await expect(title(page)).toHaveText('Yahtzee');
  await tap(page, 'Go on Round 1 of 13');
  await expect(button(page, 'Sixes, worth 12')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Die 5: 6' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.reload();
  await expect(button(page, 'Sixes, worth 12')).toBeVisible();
  await page.goBack();
  await page.goForward();
  await expect(button(page, 'Sixes, worth 12')).toBeVisible();
  expect((await saved(page)).game).toMatchObject({ id, step });
});

test('a new game asks before it ends the one that is on', async ({ page }) => {
  await page.goto('/');
  await startWith(page, {});
  const { id } = (await saved(page)).game;
  const question = page.getByRole('dialog', { name: 'End the game that is on?' });
  await page.goBack();

  // Back and Escape only close the question, and the setup stays as it was.
  await tap(page, 'Change players');
  await tap(page, 'Add a bot');
  for (const close of [() => page.goBack(), () => page.keyboard.press('Escape')]) {
    await tap(page, 'Start');
    await expect(question).toBeVisible();
    await close();
    await expect(question).toHaveCount(0);
    await expect(title(page)).toHaveText('New game');
    await expect(page.getByRole('button', { name: 'Remove Dot' })).toBeVisible();
  }
  await page.goForward();
  await expect(question).toHaveCount(0);

  await tap(page, 'Start');
  await tap(page, 'Keep playing');
  await expect(page.getByText('Round 1 of 13')).toBeVisible();
  expect((await saved(page)).game.id).toBe(id);
  await page.goBack();
  await expect(title(page)).toHaveText('Yahtzee');

  await tap(page, 'Change players');
  await tap(page, 'Add a bot');
  await tap(page, 'Start');
  await tap(page, 'End it and start new');
  await expect(page.getByText('Round 1 of 13')).toBeVisible();
  expect((await saved(page)).game.id).not.toBe(id);
  expect(await seats(page)).toHaveLength(2);
  await page.goBack();
  await expect(title(page)).toHaveText('Yahtzee');
});

test('every page has a way back to where you came from', async ({ page }) => {
  await page.goto('/');
  await tap(page, 'Settings');
  await expect(title(page)).toBeFocused();
  await tap(page, 'About');
  await expect(page.getByText('nothing to do with Hasbro')).toBeVisible();
  await expect(page.getByText(/Version \d+\.\d+\.\d+/)).toBeVisible();
  await page.getByText('Preact').click();
  await expect(page.getByText('Permission is hereby granted')).toBeVisible();
  await page.reload();
  await tap(page, 'Back');
  await expect(title(page)).toHaveText('Settings');
  await page.getByRole('button', { name: 'Back' }).dblclick();
  await expect(title(page)).toHaveText('Yahtzee');

  await startWith(page, {});
  for (const [name, heading] of [
    ['Settings', 'Settings'],
    ['How to play', 'How to play'],
  ] as const) {
    await tap(page, 'Menu');
    await tap(page, name);
    await expect(title(page)).toHaveText(heading);
    await page.goBack();
    await expect(page.getByText('Round 1 of 13')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await tap(page, 'Menu');
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Round 1 of 13')).toBeVisible();
});

test('settings show at once what they do, in a game too, and are kept', async ({ page }) => {
  await knownDice(page);
  await page.goto('/');
  await startWith(page, {});
  await nextDice(page, 5, 5, 2, 5, 3);
  await button(page, /^Roll/).click();
  await expect(button(page, 'Fives, worth 15')).toBeVisible();
  await tap(page, 'Menu');
  await tap(page, 'Settings');

  const before = await colour(page, '--paper');
  await page.getByRole('radio', { name: 'Night, Studio' }).check();
  expect(await colour(page, '--paper')).not.toBe(before);
  const follow = page.getByRole('checkbox', { name: 'Follow the theme' });
  await expect(follow).toBeChecked();
  await expect(page.getByText('Green and matte, as in Night')).toBeVisible();
  await page.getByRole('radio', { name: 'Glass' }).check();
  await expect(follow).not.toBeChecked();
  await page.getByRole('radio', { name: 'Blue' }).check();
  await page.getByRole('radio', { name: 'Citrus, Studio' }).check();
  await expect(page.getByText('Blue and glass, in every theme')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Score with one tap' }).check();
  await expect(page.getByText('Tap a row, and it is scored')).toBeVisible();
  const citrus = await colour(page, '--floor-top');

  await tap(page, 'Back');
  expect(await colour(page, '--floor-top')).toBe(citrus);
  await button(page, 'Fives, worth 15').click();
  await expect(page.getByText('Round 2 of 13')).toBeVisible();

  await page.goto('about:blank');
  await page.goto('/');
  expect(await colour(page, '--floor-top')).toBe(citrus);
  await tap(page, 'Settings');
  await expect(page.getByText('Blue and glass, in every theme')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Score with one tap' })).toBeChecked();
  await follow.check();
  await expect(page.getByText('Black and matte, as in Citrus')).toBeVisible();
});

test('the app opens without a storage for settings, and says that they are not kept', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('Blocked');
      },
    });
  });
  await page.goto('/');
  await tap(page, 'Settings');
  const before = await colour(page, '--floor-top');
  await page.getByRole('radio', { name: 'Cobalt, Studio' }).check();
  await expect(page.getByRole('alert')).toContainText('cannot be saved');
  expect(await colour(page, '--floor-top')).not.toBe(before);
});

test('the setup works with only a keyboard, and the focus is never lost', async ({ page }) => {
  await page.goto('/');
  await tap(page, 'Change players');
  const press = async (name: string, key = 'Enter') => {
    await page.getByRole('button', { name }).focus();
    await page.keyboard.press(key);
  };
  const focused = (name: string) => expect(page.getByRole('button', { name })).toBeFocused();
  for (let more = 0; more < 5; more++) await press('Add a bot');
  await focused('Add a bot');
  await expect(page.getByRole('status')).toHaveText('Otto added. 6 is the most');
  await expect(page.getByRole('listitem')).toHaveCount(6);
  await press('Move Otto up');
  await focused('Move Otto up');
  await press('Remove Otto');
  await focused('Remove Robin');
  await press('Remove Robin');
  await focused('Remove Bolt');
  await press('Move Dot up');
  await expect(page.getByRole('textbox', { name: 'Name of bot 1' })).toBeFocused();
  for (const name of ['Dot', 'Pip', 'Bolt']) await press(`Remove ${name}`);
  await expect(page.getByRole('textbox', { name: 'Name of player 1' })).toBeFocused();
  await page.keyboard.type('Maximilian the first');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Name of player 1' })).toHaveValue('Maximilian t');
});

test('a slow answer does not take you away from where you went', async ({ page }) => {
  await knownDice(page);
  await page.goto('/');
  await startWith(page, {});
  await page.goBack();
  await expect(title(page)).toHaveText('Yahtzee');
  await tap(page, 'Change players');
  // The storage answers late.
  await page.evaluate(() => {
    const real = IDBDatabase.prototype.transaction;
    let isLate = true;
    Object.assign(window, { answer: () => (isLate = false) });
    IDBDatabase.prototype.transaction = function (...args) {
      if (isLate) throw new Error('Not yet');
      return real.apply(this, args);
    };
  });
  await tap(page, 'Start');
  await tap(page, 'End it and start new');
  await expect(page.getByText('Opening your game')).toBeVisible();
  await page.goBack();
  await expect(title(page)).toHaveText('New game');
  await page.evaluate(() => (window as unknown as { answer: () => void }).answer());
  await page.waitForTimeout(600);
  await expect(title(page)).toHaveText('New game');
});

test('the guide says what each row gives', async ({ page }) => {
  await page.goto('/');
  await tap(page, 'How to play');
  const row = (name: string) => page.getByRole('listitem').filter({ hasText: name });
  await expect(row('Large straight5 in a row')).toContainText('40');
  await expect(page.getByText('with 63 points or more')).toContainText('35 on top');
  await expect(page.getByText('Full house 25, Small straight 30, Large straight 40')).toBeVisible();
});
