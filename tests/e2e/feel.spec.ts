import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { button, DEV, knownDice, nextDice, startWith } from './known-dice.ts';

declare global {
  interface Window {
    /** What the speaker and the motor got since the last look. */
    felt: { knocks: number; stops: number; contexts: number; calms: number; pulses: number[][] };
    asked: { type?: string }[];
    move(x: number | null): void;
    swing(seconds: number): Promise<void>;
    questions: number;
  }
}

/** Counts what is played, and lets a test move the phone. */
async function phone(page: Page) {
  await page.addInitScript(() => {
    window.felt = { knocks: 0, stops: 0, contexts: 0, calms: 0, pulses: [] };
    const { start, stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...when) {
      window.felt.knocks++;
      return start.apply(this, when);
    };
    AudioBufferSourceNode.prototype.stop = function (...when) {
      window.felt.stops++;
      return stop.apply(this, when);
    };
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor(options?: AudioContextOptions) {
        super(options);
        window.felt.contexts++;
      }
    };
    navigator.vibrate = (pulses) => {
      if (Array.isArray(pulses)) window.felt.pulses.push(pulses);
      else window.felt.calms++;
      return true;
    };
    // A browser that gives movement without a question. The tests of the iPhone put one here.
    Object.assign(DeviceMotionEvent, { requestPermission: undefined });
    window.move = (x) => {
      const acceleration = { x, y: x && 0, z: x && 0 };
      window.dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration }));
    };
    const real = window.setTimeout;
    window.swing = async (seconds) => {
      for (let index = 0; index < seconds * 10; index++) {
        window.move(index % 2 ? 22 : -22);
        await new Promise((then) => real(then, 100));
      }
    };
  });
}
/** Since the last look. */
const felt = (page: Page) =>
  page.evaluate(() => {
    const now = window.felt;
    window.felt = { knocks: 0, stops: 0, contexts: 0, calms: 0, pulses: [] };
    return now;
  });
const knocks = (page: Page) => page.evaluate(() => window.felt.knocks);
/** Long enough for the phone to be at rest again. */
const shake = async (page: Page, seconds = 0.6) => {
  await page.waitForTimeout(450);
  await page.evaluate((time) => window.swing(time), seconds);
};
const rolls = (page: Page) =>
  page.evaluate(() => window.asked.filter(({ type }) => type === 'roll').length);
const hide = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
const open = async (page: Page, query: string) => {
  await phone(page);
  await page.goto(`${DEV}?${query}`);
  await expect(page.getByRole('main')).toBeVisible();
};

test('a throw is heard by everyone, and felt only by who throws', async ({ page }, { project }) => {
  await phone(page);
  await knownDice(page);
  await page.goto('/');
  await startWith(page, { people: 1, bots: 1 });
  await nextDice(page, 1, 2, 3, 4, 6);
  await button(page, 'Roll').click();
  await expect.poll(() => knocks(page)).toBe(15);
  const mine = await felt(page);
  expect(mine.pulses).toHaveLength(project.name === 'phone' ? 1 : 0);
  expect(mine.contexts).toBeLessThanOrEqual(1);

  await button(page, /^Ones, worth/).click();
  await button(page, /^Score/).click();
  await expect(page.getByText('Round 2 of 13')).toBeVisible();
  const bots = await felt(page);
  expect(bots.knocks).toBeGreaterThanOrEqual(15);
  expect(bots.pulses).toEqual([]);
});

test('held dice are not heard', async ({ page }) => {
  await phone(page);
  await knownDice(page);
  await page.goto('/');
  await startWith(page, {});
  await nextDice(page, 1, 2, 3, 4, 6);
  await button(page, 'Roll').click();
  for (const die of [1, 2, 3, 4]) await button(page, new RegExp(`^Die ${die}`)).click();
  await felt(page);
  await button(page, 'Roll').click();
  await expect.poll(() => knocks(page)).toBe(3);
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`bots that hurry are silent, with motion: ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await phone(page);
    await page.goto('/');
    await startWith(page, { people: 1, bots: 1 });
    await button(page, 'Roll').click();
    await button(page, /^Ones, worth/).click();
    await button(page, /^Score/).click();
    await button(page, 'Faster').click();
    await felt(page);
    await expect(page.getByText('Round 2 of 13')).toBeVisible({ timeout: 15_000 });
    expect(await felt(page)).toMatchObject({ knocks: 0, pulses: [] });
  });
}

test('a tap on "Faster" stops the sound of the throw that is on', async ({ page }) => {
  await phone(page);
  await page.goto('/');
  await startWith(page, { people: 1, bots: 1 });
  await button(page, 'Roll').click();
  await button(page, /^Ones, worth/).click();
  await button(page, /^Score/).click();
  // All in the page, because a throw is over before a busy computer comes back to us.
  const stops = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((then) => setTimeout(then, ms));
    window.felt.knocks = 0;
    while (window.felt.knocks < 15) await wait(5);
    window.felt.stops = 0;
    const isFaster = ({ textContent }: Element) => textContent?.includes('Faster');
    [...document.querySelectorAll('button')].find(isFaster)?.click();
    await wait(50);
    return window.felt.stops;
  });
  expect(stops).toBe(15);
});

test('with less motion the dice are put down, with one knock each', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'case=your-turn');
  await button(page, 'Roll').click();
  await expect.poll(() => knocks(page)).toBe(5);
});

test('a hidden page is silent and still, also when a throw was on', async ({ page }, {
  project,
}) => {
  await open(page, 'case=your-turn&slow=throw');
  await button(page, 'Roll').click();
  await expect.poll(() => knocks(page)).toBe(15);
  await felt(page);
  await hide(page);
  const { stops, calms } = await felt(page);
  expect(stops).toBe(15);
  expect(calms).toBe(project.name === 'phone' ? 1 : 0);
});

test('hiding the settings stops the sound that was chosen there', async ({ page }) => {
  await open(page, 'case=turn&page=settings');
  await page.getByRole('radio', { name: 'Arcade' }).click();
  await expect.poll(() => knocks(page)).toBe(15);
  await felt(page);
  await hide(page);
  expect((await felt(page)).stops).toBe(15);
});

test('leaving a game in the middle of a throw silences it', async ({ page }) => {
  await open(page, 'case=your-turn&slow=throw');
  await button(page, 'Roll').click();
  await expect.poll(() => knocks(page)).toBe(15);
  await felt(page);
  await page.goBack();
  await expect(page.getByRole('button', { name: /^Go on/ })).toBeVisible();
  expect((await felt(page)).stops).toBe(15);
});

test('choosing a sound plays it, also the one that is on, and it is kept', async ({ page }) => {
  await phone(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  for (const name of ['Felt', 'Leather cup', 'Glass', 'Arcade', 'Wooden table']) {
    await felt(page);
    const choice = page.getByRole('radio', { name, exact: true }).and(page.locator('[name=sound]'));
    await choice.click();
    await expect.poll(() => knocks(page)).toBeGreaterThanOrEqual(15);
    await expect(choice).toBeChecked();
  }
  await felt(page);
  await page.getByRole('radio', { name: 'Wooden table' }).click();
  await expect.poll(() => knocks(page)).toBe(15);

  await page.keyboard.press('Space');
  await expect.poll(() => knocks(page)).toBe(30);
  await felt(page);
  await page.keyboard.press('ArrowRight');
  const felted = page.getByRole('radio', { name: 'Felt', exact: true });
  await expect(felted.and(page.locator('[name=sound]'))).toBeChecked();
  await expect.poll(() => knocks(page)).toBe(15);
  // Space on one that is not on yet chooses it, and plays it once.
  await felt(page);
  await page.getByRole('radio', { name: 'Arcade' }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('radio', { name: 'Arcade' })).toBeChecked();
  await expect.poll(() => knocks(page)).toBe(15);
  await page.waitForTimeout(200);
  expect(await knocks(page)).toBe(15);

  await page.getByRole('radio', { name: 'None' }).click();
  await felt(page);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'None' })).toBeChecked();
  await page.getByRole('radio', { name: 'None' }).click();
  expect(await felt(page)).toMatchObject({ knocks: 0, contexts: 0 });
});

test('a switch shows only where the device can do it', async ({ page }, { project }) => {
  await open(page, 'case=turn&page=settings');
  const vibrates = page.getByRole('checkbox', { name: /^Vibrate/ });
  const shakes = page.getByRole('checkbox', { name: /^Shake to roll/ });
  // What a browser without the sensor can send.
  await page.evaluate(() => window.move(null));
  await expect(vibrates).toHaveCount(project.name === 'phone' ? 1 : 0);
  await expect(shakes).toHaveCount(0);
  await page.evaluate(() => window.move(0.1));
  await expect(shakes).toHaveCount(project.name === 'phone' ? 1 : 0);
  if (project.name !== 'phone') return;
  await expect(vibrates).toBeChecked();
  await expect(shakes).not.toBeChecked();
  await vibrates.click();
  expect((await felt(page)).pulses).toEqual([]);
  await vibrates.click();
  expect((await felt(page)).pulses).toHaveLength(1);
});

test.describe('shaking', () => {
  test.skip(({ isMobile }) => !isMobile, 'Only on a phone');
  test('rolls once, however long it is, and never rolls a Yahtzee away', async ({ page }) => {
    await open(page, 'case=your-turn&shake');
    await shake(page, 0.2);
    expect(await rolls(page)).toBe(0);
    await shake(page, 2);
    expect(await rolls(page)).toBe(1);
    await expect(button(page, 'Yahtzee, worth 50')).toBeVisible();
    await shake(page);
    await page.waitForTimeout(1700);
    await shake(page);
    expect(await rolls(page)).toBe(1);
    await button(page, 'Roll').click();
    expect(await rolls(page)).toBe(2);
  });

  test('in joy does not roll for the next player', async ({ page }) => {
    await open(page, 'case=pass&shake');
    await button(page, 'Roll').click();
    await expect(button(page, 'Yahtzee, worth 50')).toBeVisible();
    // All in the page, because the celebration is over before a busy computer comes back to us.
    await page.evaluate(async () => {
      const tap = async (label: RegExp) => {
        const isIt = (each: Element) =>
          label.test(each.getAttribute('aria-label') ?? each.textContent ?? '');
        [...document.querySelectorAll('button')].find(isIt)?.click();
        await new Promise((then) => setTimeout(then, 50));
      };
      await tap(/^Yahtzee, worth/);
      await tap(/^Score 50/);
      await window.swing(0.5);
    });
    expect(await page.evaluate(() => window.asked.map(({ type }) => type))).toEqual([
      'roll',
      'score',
    ]);
    await expect(button(page, 'Roll')).toBeVisible();
    await page.waitForTimeout(1600);
    await shake(page);
    expect(await rolls(page)).toBe(2);
  });

  test('during a throw does nothing, also when it goes on after the throw', async ({ page }) => {
    await open(page, 'case=turn&shake');
    await button(page, 'Roll').click();
    await page.evaluate(() => window.swing(1.8));
    await expect(button(page, 'Roll')).toBeVisible();
    expect(await rolls(page)).toBe(1);
  });

  test('works again after a rest', async ({ page }) => {
    await phone(page);
    await knownDice(page);
    await page.addInitScript(() => localStorage.setItem('settings', '{"shake":true}'));
    await page.goto('/');
    await startWith(page, {});
    await nextDice(page, 1, 2, 3, 4, 6, 1, 1, 3, 4, 6);
    await shake(page);
    await expect(button(page, 'Ones, worth 1')).toBeVisible();
    await shake(page);
    await expect(button(page, 'Ones, worth 2')).toBeVisible();
  });

  for (const [when, query] of [
    ['on the turn of a bot', 'case=bot&shake'],
    ['when only a saved roll is left', 'case=saved&shake'],
    ['when it is off', 'case=turn'],
  ] as const) {
    test(`does nothing ${when}`, async ({ page }) => {
      await open(page, query);
      await shake(page);
      expect(await page.evaluate(() => window.asked)).toEqual([]);
    });
  }

  test('does nothing with a row selected or with the menu open', async ({ page }) => {
    await open(page, 'case=turn&shake');
    await button(page, /^Fives, worth/).click();
    await shake(page);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Menu' }).click();
    await shake(page);
    expect(await rolls(page)).toBe(0);
    await page.getByRole('button', { name: 'Back to the game' }).click();
    await shake(page);
    expect(await rolls(page)).toBe(1);
  });
});

test.describe('the question of an iPhone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Only on a phone');
  const iPhone = async (page: Page, answer: 'granted' | 'denied' | 'error') => {
    await phone(page);
    await page.addInitScript((given) => {
      window.questions = 0;
      Object.assign(DeviceMotionEvent, {
        async requestPermission() {
          if (!navigator.userActivation.isActive) throw new Error('No tap');
          window.questions++;
          if (given === 'error') throw new Error('Something else');
          return given;
        },
      });
    }, answer);
  };
  const questions = (page: Page) => page.evaluate(() => window.questions);
  const shakes = (page: Page) => page.getByRole('checkbox', { name: /^Shake to roll/ });

  test('comes with the switch, and again at the first tap in a game after opening', async ({
    page,
  }) => {
    await iPhone(page, 'granted');
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings' }).click();
    expect(await questions(page)).toBe(0);
    await shakes(page).click();
    expect(await questions(page)).toBe(1);
    await expect(page.getByRole('alert')).toHaveCount(0);

    await page.reload();
    await expect(shakes(page)).toBeChecked();
    await page.getByRole('button', { name: 'Back' }).click();
    await startWith(page, {});
    await expect(page.getByText('Round 1 of 13')).toBeVisible();
    expect(await questions(page)).toBe(0);
    await page.getByText('Round 1 of 13').click();
    await expect.poll(() => questions(page)).toBe(1);
    await shake(page);
    await expect(button(page, /worth/).first()).toBeVisible();
    expect(await questions(page)).toBe(1);
  });

  for (const answer of ['denied', 'error'] as const) {
    test(`answered with ${answer} says why shaking does not work, and keeps the choice`, async ({
      page,
    }) => {
      await iPhone(page, answer);
      await page.goto('/');
      await page.getByRole('button', { name: 'Settings' }).click();
      await shakes(page).click();
      await expect(page.getByRole('alert')).toContainText('motion is not allowed');
      await expect(shakes(page)).toBeChecked();
      await shakes(page).click();
      await expect(page.getByRole('alert')).toHaveCount(0);
    });
  }
});
