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
  await tap(page, 'Players and bots');
  await page.getByRole('textbox', { name: 'Name of player 1' }).fill('Anna');
  await tap(page, 'Add a person');
  await page.getByRole('textbox', { name: 'Name of player 3' }).fill('Ben');
  await tap(page, 'Move Ben up');
  await page.getByRole('combobox', { name: 'Level of Bot Dot' }).selectOption('Hard');
  await page.getByRole('combobox', { name: 'Statistics for' }).selectOption('Ben');
  await page.getByRole('checkbox', { name: 'Save unused rolls' }).check();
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
  await expect(page.getByRole('button', { name: 'Players and bots' })).toContainText(
    'Anna, Ben, Bot Dot (hard) Statistics for Ben',
  );
  await expect(page.getByRole('checkbox', { name: 'Save unused rolls' })).toBeChecked();
  await tap(page, 'New game');
  await tap(page, 'End it and start new');
  await expect(title(page)).toContainText('Anna');
  const second = (await saved(page)).game;
  expect(second.id).not.toBe(first.id);
  expect(second).toMatchObject({ seats: first.seats, you: 1, state: { withSavedRolls: true } });
});

test('the start, "New game" and the settings show one and the same next game', async ({ page }) => {
  const players = page.getByRole('button', { name: 'Players and bots' });
  const saves = page.getByRole('checkbox', { name: 'Save unused rolls' });
  const level = (bot: string) => page.getByRole('combobox', { name: `Level of Bot ${bot}` });
  await page.goto('/');
  await expect(players).toContainText('You, Bot Dot (medium)');
  await expect(saves).not.toBeChecked();
  await expect(page.getByText("Rolls you don't use are kept for later turns")).toBeVisible();
  await saves.check();

  await tap(page, 'Settings');
  const game = page.getByRole('group', { name: 'Game', exact: true });
  await expect(game.getByRole('checkbox', { name: 'Save unused rolls' })).toBeChecked();
  await level('Dot').selectOption('Easy');
  for (let more = 0; more < 4; more++) await tap(page, 'Add a bot');
  await level('Otto').selectOption('Hard');
  await tap(page, 'Back');
  const all =
    'You, Bot Dot (easy), Bot Pip (easy), Bot Bolt (easy), Bot Robin (easy), Bot Otto (hard)';
  await expect(players).toContainText(all);

  // Nothing was started, and still it is kept.
  await page.reload();
  await expect(players).toContainText(all);
  await players.click();
  await expect(level('Otto')).toHaveValue('hard');
  await expect(saves).toBeChecked();
  for (const bot of ['Pip', 'Bolt', 'Robin']) await tap(page, `Remove Bot ${bot}`);
  await tap(page, 'Back');
  await tap(page, /^Play\b/);
  await expect(page.getByText('Round 1 of 13')).toBeVisible();
  expect((await saved(page)).game).toMatchObject({
    seats: [{ kind: 'person' }, { name: 'Dot', level: 'easy' }, { name: 'Otto', level: 'hard' }],
    state: { withSavedRolls: true },
  });
});

test('a change during a game is for the next one, and says so', async ({ page }) => {
  await knownDice(page);
  await page.goto('/');
  await startWith(page, {});
  const before = (await saved(page)).game;
  await tap(page, 'Menu');
  await tap(page, 'Settings');
  await expect(page.getByText('This is for the next one')).toBeVisible();
  await tap(page, 'Add a bot');
  await page.getByRole('checkbox', { name: 'Save unused rolls' }).check();
  await tap(page, 'Back');
  await expect(page.getByText('Round 1 of 13')).toBeVisible();
  expect((await saved(page)).game).toMatchObject({ id: before.id, seats: before.seats });
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Players and bots' })).toContainText(
    'Next game: You, Bot Dot',
  );
  await tap(page, 'New game');
  await tap(page, 'End it and start new');
  await expect(page.getByText('Round 1 of 13')).toBeVisible();
  const { seats: now, state } = (await saved(page)).game;
  expect(now).toHaveLength(2);
  expect(state).toMatchObject({ withSavedRolls: true });
});

/** What the settings hold for the next game. */
const nextGame = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('settings') ?? '{}').nextGame);

test('looking around, or changing something back, leaves the next game as it was', async ({
  page,
}) => {
  await page.goto('/');
  await tap(page, 'Players and bots');
  const name = page.getByRole('textbox', { name: 'Name of bot 2' });
  await name.focus();
  await name.press('Enter');
  expect(await nextGame(page)).toBeNull();
  const saves = page.getByRole('checkbox', { name: 'Save unused rolls' });
  await saves.check();
  expect(await nextGame(page)).toMatchObject({ after: null, setup: { withSavedRolls: true } });
  await saves.uncheck();
  expect(await nextGame(page)).toBeNull();
});

test('what another tab chose for the next game shows after opening the game again', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await startWith(page, {});
  await page.goBack();
  const other = await context.newPage();
  await other.goto('/');
  await other.getByRole('checkbox', { name: 'Save unused rolls' }).check();
  await tap(page, /^Go on/);
  await expect(page.getByText('Round 1 of 13')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('checkbox', { name: 'Save unused rolls' })).toBeChecked();
});

test('a tab that is shown again does not put back what another tab chose', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await tap(page, 'Players and bots');
  const other = await context.newPage();
  await other.goto('/');
  await tap(other, 'Settings');
  await other.getByRole('combobox', { name: 'Level of Bot Dot' }).selectOption('Hard');
  await tap(other, 'Add a bot');
  // Two tabs of a test are never hidden, so this is what the first one gets when someone goes back to it.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByRole('combobox', { name: 'Level of Bot Pip' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Save unused rolls' }).check();
  await tap(page, 'Back');
  await expect(page.getByRole('button', { name: 'Players and bots' })).toContainText(
    'You, Bot Dot (hard), Bot Pip (hard)',
  );
  await tap(page, /^Play\b/);
  await expect(page.getByText('Round 1 of 13')).toBeVisible();
  // So it cannot come back, whatever happens to this game.
  expect(await nextGame(page)).toBeNull();
});

test('who stays alone without a name is "you", also for the statistics', async ({ page }) => {
  await page.goto('/');
  await tap(page, 'Players and bots');
  await tap(page, 'Add a person');
  await tap(page, 'Remove Player 1');
  await expect(page.getByRole('combobox', { name: 'Statistics for' })).toContainText('You');
  await tap(page, 'Start');
  await expect(page.getByText('Round 1 of 13')).toBeVisible();
  expect((await saved(page)).game).toMatchObject({ you: 1 });
});

test('a name can be emptied and typed again, with a space in it', async ({ page }) => {
  await page.goto('/');
  await tap(page, 'Settings');
  const name = page.getByRole('textbox', { name: 'Name of bot 2' });
  await name.fill('');
  await expect(name).toHaveValue('');
  await name.pressSequentially('Mr X');
  await expect(name).toHaveValue('Mr X');
  await tap(page, 'Back');
  await expect(page.getByRole('button', { name: 'Players and bots' })).toContainText('Bot Mr X');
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
  await tap(page, 'Players and bots');
  await tap(page, 'Add a bot');
  for (const close of [() => page.goBack(), () => page.keyboard.press('Escape')]) {
    await tap(page, 'Start');
    await expect(question).toBeVisible();
    await close();
    await expect(question).toHaveCount(0);
    await expect(title(page)).toHaveText('New game');
    await expect(page.getByRole('button', { name: 'Remove Bot Dot' })).toBeVisible();
  }
  await page.goForward();
  await expect(question).toHaveCount(0);

  await tap(page, 'Start');
  await tap(page, 'Keep playing');
  await expect(page.getByText('Round 1 of 13')).toBeVisible();
  expect((await saved(page)).game.id).toBe(id);
  await page.goBack();
  await expect(title(page)).toHaveText('Yahtzee');

  // What was chosen is still there.
  await tap(page, 'New game');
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
  await expect(page.getByText('The MIT License')).toBeVisible();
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
  // The bar of the phone above the app.
  const bar = page.locator('meta[name=theme-color]');
  await expect(bar).toHaveAttribute('content', await colour(page, '--floor-top'));
  const follow = page.getByRole('checkbox', { name: 'Follow the theme' });
  await expect(follow).toBeChecked();
  await expect(page.getByText('Green and matte, as in Night')).toBeVisible();
  await page.getByRole('group', { name: 'Dice', exact: true }).getByLabel('Glass').check();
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
  await tap(page, 'Players and bots');
  await expect(title(page)).toBeFocused();
  const press = async (name: string, key = 'Enter') => {
    await page.getByRole('button', { name }).focus();
    await page.keyboard.press(key);
  };
  const focused = (name: string) => expect(page.getByRole('button', { name })).toBeFocused();
  for (let more = 0; more < 5; more++) await press('Add a bot');
  await focused('Add a bot');
  await expect(page.getByRole('status')).toHaveText('Bot Otto added. 6 is the most');
  await expect(page.getByRole('listitem')).toHaveCount(6);
  await press('Move Bot Otto up');
  await focused('Move Bot Otto up');
  await press('Remove Bot Otto');
  await focused('Remove Bot Robin');
  await press('Remove Bot Robin');
  await focused('Remove Bot Bolt');
  await press('Move Bot Dot up');
  await expect(page.getByRole('textbox', { name: 'Name of bot 1' })).toBeFocused();
  for (const name of ['Dot', 'Pip', 'Bolt']) await press(`Remove Bot ${name}`);
  await expect(page.getByRole('textbox', { name: 'Name of player 1' })).toBeFocused();
  await page.keyboard.type('Maximilian the first');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Name of player 1' })).toHaveValue('Maximilian t');
});

test('a name of letters that take much room is cut between two letters', async ({ page }) => {
  const family = '\u{1f469}\u200d\u{1f469}\u200d\u{1f467}\u200d\u{1f466}';
  await page.goto('/');
  await tap(page, 'Players and bots');
  await expect(title(page)).toBeFocused();
  const name = page.getByRole('textbox', { name: 'Name of player 1' });
  await name.focus();
  await page.keyboard.insertText(family.repeat(15));
  await page.keyboard.press('Enter');
  await expect(name).toHaveValue(family.repeat(12));
});

test('who plays alone keeps the name that was typed', async ({ page }) => {
  await page.goto('/');
  await tap(page, 'Players and bots');
  await page.getByRole('textbox', { name: 'Name of player 1' }).fill('Anna');
  await expect(page.getByRole('combobox', { name: 'Statistics for' })).toContainText('Anna');
  await tap(page, 'Start');
  await expect(title(page)).toContainText('Anna');
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Players and bots' })).toContainText(
    'Anna, Bot Dot (medium)',
  );
});

test('with Tab and Shift+Tab, what has the focus is never under something else', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  const hidden = () =>
    page.evaluate(() => {
      const element = document.activeElement;
      if (!element?.closest('.menu-body')) return null;
      const { left, top, width, height } = element.getBoundingClientRect();
      const isSeen = [3, height - 3].every((down) => {
        const hit = document.elementFromPoint(left + width / 2, top + down);
        return hit && (element.contains(hit) || hit.contains(element));
      });
      return isSeen ? null : element.ariaLabel || element.outerHTML;
    });
  for (const [name, more] of [
    ['Settings', 0],
    ['Players and bots', 4],
  ] as const) {
    await tap(page, name);
    for (let bot = 0; bot < more; bot++) await tap(page, 'Add a bot');
    await title(page).focus();
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let press = 0; press < 30; press++) {
        await page.keyboard.press(key);
        expect.soft(await hidden(), `${key} in ${name}`).toBeNull();
      }
    }
    await tap(page, 'Back');
  }
});

test('a page scrolls at once with the keyboard, and with the wheel anywhere', async ({ page }, {
  project,
}) => {
  await page.goto('/');
  await tap(page, 'How to play');
  await expect(title(page)).toBeFocused();
  const last = page.getByRole('heading', { name: 'Bots' });
  await expect(last).not.toBeInViewport();
  await page.keyboard.press('End');
  await expect(last).toBeInViewport();
  await page.keyboard.press('Home');
  // Until it lies still: a wheel that turns during the way up is lost.
  await expect.poll(() => page.getByRole('main').evaluate((main) => main.scrollTop)).toBe(0);
  await page.mouse.move(100, 300);
  await page.mouse.wheel(0, 5000);
  await expect(last).toBeInViewport();
  if (project.name === 'laptop') {
    await expect(page.getByRole('button', { name: 'Back' })).toBeInViewport();
  }
});

test('the guide says what each row gives', async ({ page }) => {
  await page.goto('/');
  await tap(page, 'How to play');
  const row = (name: string) =>
    page.getByRole('listitem').filter({ hasText: new RegExp(`^${name}`) });
  await expect(row('Large straight')).toContainText('40');
  await expect(page.getByText('with 63 points or more')).toContainText('35 on top');
  await expect(page.getByText('Full house 25, Small straight 30, Large straight 40')).toBeVisible();
  await expect(page.getByText('After the 3 regular rolls of a turn')).toBeVisible();
});

test('a game that opens has the focus on its title, and says whose turn it is', async ({
  page,
}) => {
  await knownDice(page);
  await page.goto('/');
  const status = page.getByRole('status');
  const opens = async (text: string) => {
    await expect(page.getByText('Round 1 of 13')).toBeVisible();
    await expect(title(page)).toBeFocused();
    await expect(status).toHaveText(text);
  };
  await tap(page, /^Play\b/);
  await expect(title(page)).toBeFocused();
  await expect(status).not.toBeEmpty();
  await page.goBack();

  await tap(page, 'Players and bots');
  await tap(page, 'Add a person');
  await tap(page, 'Remove Bot Dot');
  await page.getByRole('textbox', { name: 'Name of player 1' }).fill('Anna');
  await tap(page, 'Start');
  await tap(page, 'End it and start new');
  await opens('Pass the phone to Anna');
  await nextDice(page, 1, 2, 4, 6, 6);
  await button(page, /^Roll/).click();
  await expect(status).toContainText('1, 2, 4, 6, 6');
  for (const theme of ['Wine', 'Ember']) {
    await tap(page, 'Menu');
    await tap(page, 'Settings');
    await page.getByRole('radio', { name: new RegExp(`^${theme}`) }).check();
    await tap(page, 'Back');
    await opens('Pass the phone to Anna');
  }
  await page.goBack();
  await tap(page, /^Go on/);
  await opens('Pass the phone to Anna');
});
