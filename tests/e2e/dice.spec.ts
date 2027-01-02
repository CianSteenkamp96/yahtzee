import { expect, type Page, test } from '@playwright/test';
import { ROLL_LENGTHS, ROLL_MS } from '../../src/ui/dice/use-throw.ts';
import { THEMES } from '../../src/ui/themes.ts';
import { contrastOfPips, difference, readDie } from './pixels.ts';

/** The page for developers, which is not in the built app. See playwright.config.ts. */
const address = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4719) + 1000}/dev/dice.html`;
/** The angle of each die in the tray of that page. */
const TRAY_ANGLES = [-18, 24, 11, -32, 40];

const open = (page: Page, roll = 'short') => page.goto(`${address}?theme=ember&roll=${roll}`);
/** Opens the page with a clock that stands still, so that a throw never ends by itself. */
async function openStill(page: Page, roll?: string) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await open(page, roll);
}
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const row = (page: Page) => page.locator('.row .die');
const tray = (page: Page) => page.locator('.tray .die');
const still = (page: Page) => expect(page.locator('output')).toHaveText('still');
const animations = (page: Page) => page.evaluate(() => document.getAnimations().length);

/** Stops all motion at one moment of the throw, in ms, or just before the end of each path. */
const freeze = (page: Page, moment = Number.POSITIVE_INFINITY) =>
  page.evaluate(
    (moment) => {
      for (const animation of document.getAnimations()) {
        const end = Number(animation.effect?.getComputedTiming().endTime) - 0.001;
        animation.pause();
        animation.currentTime = Math.min(moment ?? end, end);
      }
    },
    Number.isFinite(moment) ? moment : null,
  );

/** What the dice on the screen show, found by looking for their pips. */
async function shown(page: Page) {
  const numbers = [];
  for (const die of await row(page).all()) numbers.push(await readDie(die));
  for (const [index, die] of (await tray(page).all()).entries()) {
    numbers.push(await readDie(die, TRAY_ANGLES[index]));
  }
  return numbers;
}
const all = (number: number) => Array.from({ length: 10 }, () => number);

test.describe('the throw', () => {
  for (const number of [1, 2, 3, 4, 5, 6]) {
    test(`ends with a ${number} on the screen when the roll is a ${number}`, async ({ page }) => {
      await openStill(page);
      await press(page, `Roll ${number}`);
      // First the tumbling die itself, on the last frame of its path.
      await freeze(page);
      await expect(page.locator('.die-cube').first()).toBeAttached();
      expect(await shown(page)).toEqual(all(number));
      await page.clock.runFor(1000);
      await still(page);
      await expect(page.locator('.die-cube')).toHaveCount(0);
      expect(await shown(page)).toEqual(all(number));
    });
  }

  for (const roll of ROLL_LENGTHS) {
    test(`takes exactly as long as was asked: ${roll}`, async ({ page }) => {
      await openStill(page, roll);
      await press(page, 'Roll 6');
      await page.clock.runFor(ROLL_MS[roll] - 1);
      // Drawn again, so that an end would show.
      await row(page).first().dispatchEvent('click');
      await expect(row(page).first()).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('output')).toHaveText('throwing');
      await page.clock.runFor(1);
      await still(page);
    });
  }

  for (const number of [1, 2, 3, 4, 5, 6]) {
    test(`that rolls long ends with a ${number} when the roll is a ${number}`, async ({ page }) => {
      await openStill(page, 'long');
      await press(page, `Roll ${number}`);
      await freeze(page);
      expect(await shown(page)).toEqual(all(number));
      // On the way it shows other numbers too, so it really rolls.
      const seen = [];
      for (const moment of [1500, 1600, 1700, 1800, 1900]) {
        await freeze(page, moment);
        seen.push(...(await shown(page)));
      }
      expect(seen.filter((each) => each !== number).length).toBeGreaterThan(10);
      await page.clock.runFor(2500);
      await still(page);
      expect(await shown(page)).toEqual(all(number));
    });
  }

  test('that rolls long turns each die in the direction in which it goes', async ({ page }) => {
    // The same throw each time. It only chooses how the dice roll, and they end on 6.
    await page.addInitScript(() => {
      let last = 7;
      Math.random = () => {
        last = (last * 48271) % 2147483647;
        return last / 2147483647;
      };
    });
    await openStill(page, 'long');
    await press(page, 'Roll 6');
    /** Where each die in the row is on the table, and how it is turned. */
    const look = () =>
      row(page).evaluateAll((dice) =>
        dice.map((die) => {
          const body = die.querySelector('.die-body') as HTMLElement;
          const { m11, m41: x, m42 } = new DOMMatrix(getComputedStyle(body).transform);
          // A die that goes up is drawn higher and larger, also when it only climbs over its edge.
          const y = m42 + ((m11 - 1) / 0.14) * 0.95 * body.offsetWidth;
          const cube = getComputedStyle(die.querySelector('.die-cube') as Element).transform;
          return { x, y, cube };
        }),
      );
    const along: number[] = [];
    for (let moment = 1450; moment < 2000; moment += 50) {
      await freeze(page, moment);
      const before = await look();
      await freeze(page, moment + 17);
      const now = await look();
      const ways = await page.evaluate(
        ({ before, now }) =>
          now.map(({ x, y, cube }, index) => {
            const then = before[index] as (typeof before)[number];
            const turned = new DOMMatrix(cube).multiply(new DOMMatrix(then.cube).inverse());
            return (x - then.x) * turned.m31 + (y - then.y) * turned.m32;
          }),
        { before, now },
      );
      along.push(...ways);
    }
    expect(along).toHaveLength(55);
    // At the moment of a bounce it is nearly nothing, in either direction.
    expect(along.filter((way) => way < -0.001)).toEqual([]);
    expect(Math.max(...along)).toBeGreaterThan(0.1);
  });

  for (const material of ['wooden', 'marble', 'glass']) {
    test(`lands without a jump in ${material}`, async ({ page }) => {
      await openStill(page);
      await page.getByLabel('Material').selectOption(material);
      await press(page, 'Roll 3');
      await freeze(page);
      const face = row(page).nth(2).locator('.die-body');
      const landing = await face.screenshot();
      await press(page, 'Finish');
      await still(page);
      // Edges are drawn a little softer on a cube. Another pattern differs more than 0.1.
      expect(await difference(page, landing, await face.screenshot())).toBeLessThan(0.05);
    });
  }

  test('is different for each die', async ({ page }) => {
    await openStill(page);
    await press(page, 'Roll 6');
    await freeze(page, 200);
    const poses = await page
      .locator('.row .die-body')
      .evaluateAll((bodies) => bodies.map((body) => getComputedStyle(body).transform));
    expect(new Set(poses).size).toBe(5);
  });

  test('comes from one side for all dice, and from either side', async ({ page }) => {
    await openStill(page);
    for (const [random, side] of [
      [0.2, -1],
      [0.8, 1],
    ] as const) {
      // Only the first number chooses the side. If each die chose, the next ones would differ.
      await page.evaluate((first) => {
        let calls = 0;
        Math.random = () => (calls++ ? (calls * 0.37) % 1 : first);
      }, random);
      await press(page, 'Roll 6');
      await freeze(page, 0);
      const sides = await page
        .locator('.die-body')
        .evaluateAll((bodies) =>
          bodies
            .slice(0, 10)
            .map((body) => Math.sign(new DOMMatrix(getComputedStyle(body).transform).m41)),
        );
      expect(sides).toEqual(Array.from({ length: 10 }, () => side));
      await press(page, 'Finish');
    }
  });

  test('lets taps through to what lies under a die in flight', async ({ page }) => {
    await openStill(page);
    await press(page, 'Roll 6');
    await freeze(page, 100);
    const caught = await page.locator('.die').evaluateAll((dice) =>
      dice.slice(0, 10).flatMap((die) => {
        const box = (die.querySelector('.die-body') as HTMLElement).getBoundingClientRect();
        const under = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return under ? [under.closest('.die') === die] : [];
      }),
    );
    expect(caught.length).toBeGreaterThan(0);
    expect(caught).not.toContain(true);
  });

  test('never makes the page wider', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await openStill(page);
    const widths = () => page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
    expect(await widths()).toEqual([360, 360]);
    for (let roll = 0; roll < 8; roll++) {
      await press(page, 'Roll');
      await freeze(page, 0);
      expect(await widths()).toEqual([360, 360]);
    }
  });

  test('never shows the new number before the die has moved', async ({ page }) => {
    await open(page);
    const frames = await page.evaluate(async () => {
      const button = [...document.querySelectorAll('button')].find(
        (element) => element.textContent?.trim() === 'Roll 6',
      );
      const die = document.querySelector('.row .die') as HTMLElement;
      const body = die.querySelector('.die-body') as HTMLElement;
      const seen: { name: string | null; away: number; pips: number }[] = [];
      button?.click();
      for (let frame = 0; frame < 20; frame++) {
        await new Promise(requestAnimationFrame);
        const { m41, m42 } = new DOMMatrix(getComputedStyle(body).transform);
        seen.push({
          name: die.ariaLabel,
          away: Math.hypot(m41, m42) / body.offsetWidth,
          // The number on a die that lies still.
          pips: die.querySelectorAll('.die-angle > .die-face .die-pip').length,
        });
      }
      return seen;
    });
    const moving = frames.filter((frame) => frame.name === 'Die 1: rolling');
    expect(moving.length).toBeGreaterThan(3);
    expect(moving[0]?.away).toBeGreaterThan(1);
    expect(frames.filter((frame) => frame.pips === 6 || frame.name === 'Die 1: 6')).toEqual([]);
  });

  test('moves only the dice that are not held', async ({ page }) => {
    await open(page);
    await row(page).nth(1).click();
    await press(page, 'Roll 6');
    await expect(page.locator('.row .die-moving')).toHaveCount(4);
    await expect(row(page).nth(1)).not.toHaveClass(/die-moving/);
    await still(page);
    expect((await shown(page)).slice(0, 5)).toEqual([6, 2, 6, 6, 6]);
  });

  test('goes on as it was when a die is held meanwhile', async ({ page }) => {
    await openStill(page);
    await press(page, 'Roll 4');
    await page.evaluate(() => Object.assign(window, { running: document.getAnimations() }));
    // The page is drawn again with another `thrown`, but with the same roll.
    await row(page).first().dispatchEvent('click');
    await expect(row(page).first()).toHaveAttribute('aria-pressed', 'true');
    const states = await page.evaluate(() =>
      (window as unknown as { running: Animation[] }).running.map(({ playState }) => playState),
    );
    expect(states.length).toBeGreaterThanOrEqual(30);
    expect(states).not.toContain('idle');
    await expect(page.locator('.row .die-moving')).toHaveCount(5);
  });

  test('can be finished at once', async ({ page }) => {
    await openStill(page);
    await press(page, 'Roll 3');
    await expect(page.locator('output')).toHaveText('throwing');
    await press(page, 'Finish');
    await still(page);
    expect(await shown(page)).toEqual(all(3));
  });

  test('ends on the last of two rolls', async ({ page }) => {
    await open(page);
    await press(page, 'Roll 2');
    await press(page, 'Roll 5');
    await expect(page.locator('output')).toHaveText('throwing');
    await still(page);
    expect(await shown(page)).toEqual(all(5));
  });

  test('is not repeated by a die that appears during it or later', async ({ page }) => {
    await openStill(page);
    await press(page, 'Roll 6');
    await expect(page.locator('.die-moving')).toHaveCount(10);
    await press(page, 'Mount again');
    await expect(page.locator('output')).toHaveText('throwing');
    await expect(page.locator('.die-moving')).toHaveCount(0);
    await page.clock.runFor(1000);
    await still(page);
    await press(page, 'Mount again');
    expect(await animations(page)).toBe(0);
    expect(await shown(page)).toEqual(all(6));
  });

  test('does not happen when the page opens, or for dice without a number', async ({ page }) => {
    await openStill(page);
    await still(page);
    expect(await animations(page)).toBe(0);
    await press(page, 'New turn');
    await expect(row(page).first()).toHaveAccessibleName('Die 1: not rolled');
    await expect(page.locator('.row .die-pip')).toHaveCount(0);
    await press(page, 'Roll blank');
    await expect(page.locator('output')).toHaveText('throwing');
    expect(await animations(page)).toBe(0);
  });

  test('is skipped when the device asks for less motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openStill(page);
    await press(page, 'Roll 6');
    await expect(row(page).first()).toHaveAccessibleName('Die 1: 6');
    await still(page);
    expect(await animations(page)).toBe(0);
    await expect(row(page).first().locator('.die-angle')).toHaveCSS('transition-duration', '0s');
    await row(page).first().click();
    expect(await animations(page)).toBe(0);
    expect(await shown(page)).toEqual(all(6));
  });

  test('stops when the device starts to ask for less motion', async ({ page }) => {
    await openStill(page);
    await press(page, 'Roll 6');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await still(page);
    await expect(page.locator('.die-moving')).toHaveCount(0);
  });
});

test.describe('a die', () => {
  test('tells its number and that it is held, and works with the keyboard', async ({ page }) => {
    await open(page);
    const die = row(page).nth(1);
    await expect(die).toHaveAccessibleName('Die 2: 2');
    await expect(die).toHaveAttribute('aria-pressed', 'false');
    await expect(die.locator('.die-bar')).toHaveCSS('opacity', '0');
    await row(page).first().focus();
    await page.keyboard.press('Tab');
    await expect(die).toBeFocused();
    const ring = () =>
      die.locator('.die-angle').evaluate((angle) => {
        const { content, borderTopWidth, borderTopColor } = getComputedStyle(angle, '::after');
        return content === 'none' ? 'none' : `${borderTopWidth} ${borderTopColor}`;
      });
    expect(await ring()).toMatch(/^3\S*px rgb\(20, 20, 20\)$/);
    const top = async () => (await die.locator('.die-body').boundingBox())?.y ?? 0;
    const low = await top();
    await page.keyboard.press('Space');
    await expect(die).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => low - (await top())).toBeGreaterThan(5);
    await expect(die.locator('.die-bar')).toHaveCSS('opacity', '1');
    await page.keyboard.press('Enter');
    await expect(die).toHaveAttribute('aria-pressed', 'false');
    await expect(die).toBeFocused();
  });

  test('keeps its pips when the device forces its own colours', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page);
    expect((await shown(page)).slice(0, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  test('has no shadow of another die on it', async ({ page }) => {
    await open(page);
    // The second die right above the first, so that its shadow falls there.
    const stacked = 'flex-flow: column-reverse; align-items: center; gap: 0';
    await page.addStyleTag({ content: `.row { ${stacked} }` });
    const die = row(page).first().locator('.die-body');
    const before = await die.screenshot();
    await page.addStyleTag({ content: '.die + .die .die-shadow { visibility: hidden }' });
    // Only what shows beside the round corners may change.
    expect(await difference(page, before, await die.screenshot())).toBeLessThan(0.01);
  });

  test('cannot be held before it is rolled', async ({ page }) => {
    await open(page);
    await press(page, 'New turn');
    const die = row(page).first();
    await expect(die).toHaveAttribute('aria-disabled', 'true');
    await die.dispatchEvent('click');
    await expect(die).toHaveAttribute('aria-pressed', 'false');
  });

  test('is at least 44 px to touch, however small it is', async ({ page }) => {
    await page.goto(`${address}?theme=ember&size=30`);
    const box = await row(page).first().boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe('pips have a contrast of at least 3 to 1 on every kind of dice', () => {
  for (const theme of Object.keys(THEMES)) {
    test(`on the floor of ${theme}`, async ({ page }, { project }) => {
      test.skip(project.name !== 'phone', 'The screen of a laptop shows nothing new here');
      test.slow();
      await page.setViewportSize({ width: 1200, height: 900 });
      // A 5 and a 6 together have a pip in all seven places.
      for (const size of [50, 66, 86]) {
        for (const value of [5, 6]) {
          await page.goto(`${address}?theme=${theme}&size=${size}&value=${value}`);
          const parts = await page.locator('.all').all();
          expect(parts).toHaveLength(2);
          for (const part of parts) {
            const pips = await contrastOfPips(part);
            expect(pips).toHaveLength(60 * value);
            expect(pips.filter(({ contrast }) => contrast < 3)).toEqual([]);
          }
        }
      }
    });
  }
});
