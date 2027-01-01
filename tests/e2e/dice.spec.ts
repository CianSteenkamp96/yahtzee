import { expect, type Page, test } from '@playwright/test';
import { THEMES } from '../../src/ui/themes.ts';
import { contrastOfPips, readDie } from './pixels.ts';

/** The page for developers, which is not in the built app. See playwright.config.ts. */
const address = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4719) + 1000}/dev/dice.html`;
/** The angle of each die in the tray of that page. */
const TRAY_ANGLES = [-18, 24, 11, -32, 40];

const open = (page: Page) => page.goto(`${address}?theme=ember`);
/** Opens the page with a clock that stands still, so that a throw never ends by itself. */
async function openStill(page: Page) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await open(page);
}
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const row = (page: Page) => page.locator('.row .die');
const tray = (page: Page) => page.locator('.tray .die');
const still = (page: Page) => expect(page.locator('output')).toHaveText('still');
const animations = (page: Page) => page.evaluate(() => document.getAnimations().length);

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
      // The clock of the throw stands still, so this is the tumbling die itself at its end.
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
      await expect(page.locator('.die-cube').first()).toBeAttached();
      expect(await shown(page)).toEqual(all(number));
      await page.clock.runFor(1000);
      await still(page);
      await expect(page.locator('.die-cube')).toHaveCount(0);
      expect(await shown(page)).toEqual(all(number));
    });
  }

  test('never shows the new number before the die has moved', async ({ page }) => {
    await open(page);
    const frames = await page.evaluate(async () => {
      const button = [...document.querySelectorAll('button')].find(
        (element) => element.textContent?.trim() === 'Roll 6',
      );
      const die = document.querySelector('.row .die') as HTMLElement;
      const body = die.querySelector('.die-body') as HTMLElement;
      const seen: { name: string | null; away: number; cube: boolean }[] = [];
      button?.click();
      for (let frame = 0; frame < 20; frame++) {
        await new Promise(requestAnimationFrame);
        const { m41, m42 } = new DOMMatrix(getComputedStyle(body).transform);
        seen.push({
          name: die.ariaLabel,
          away: Math.hypot(m41, m42) / body.offsetWidth,
          cube: Boolean(die.querySelector('.die-cube')),
        });
      }
      return seen;
    });
    const withResult = frames.filter((frame) => frame.name === 'Die 1: 6');
    expect(withResult.length).toBeGreaterThan(3);
    expect(withResult[0]?.cube).toBe(true);
    expect(withResult[0]?.away).toBeGreaterThan(1);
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
    await die.focus();
    await page.keyboard.press('Space');
    await expect(die).toHaveAttribute('aria-pressed', 'true');
    await expect(die.locator('.die-bar')).toHaveCSS('opacity', '1');
    await page.keyboard.press('Enter');
    await expect(die).toHaveAttribute('aria-pressed', 'false');
    await expect(die).toBeFocused();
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
