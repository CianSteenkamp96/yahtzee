import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { ROLL_LENGTHS, ROLL_MS } from '../../src/ui/dice/use-throw.ts';
import { button, DEV, startWith } from './known-dice.ts';

// How long the dice roll. Nothing here makes the waits shorter, as the other tests do.

const LOOKS = { studio: 'ember', lounge: 'wine' } as const;
/** In die sizes, as the looks have it. */
const TRAY_ROOM = 1.79;

for (const roll of ROLL_LENGTHS) {
  test(`dice, sound and the wait end together: ${roll}`, async ({ page }, { project }) => {
    test.skip(project.name !== 'phone', 'The same on a laptop');
    await page.addInitScript((chosen) => {
      localStorage.setItem('settings', JSON.stringify({ roll: chosen }));
      Object.assign(window, { ends: [] });
      const { start } = AudioBufferSourceNode.prototype;
      AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
        const speed = this.playbackRate.value;
        const at = performance.now() + (when - this.context.currentTime) * 1000;
        (window as unknown as { ends: number[] }).ends.push(at + 90 / speed);
        return start.call(this, when, ...rest);
      };
    }, roll);
    await page.goto('/');
    await startWith(page, {});
    await button(page, 'Roll').waitFor();
    // All in the page, because a busy computer comes back to us too late.
    const times = await page.evaluate(async () => {
      const isRoll = ({ textContent }: Element) => textContent?.startsWith('Roll');
      const find = () => [...document.querySelectorAll('button')].find(isRoll);
      const frame = () => new Promise(requestAnimationFrame);
      find()?.click();
      while (!document.querySelector('.die-moving')) await frame();
      const start = performance.now();
      while (document.querySelector('.die-moving')) await frame();
      const still = performance.now() - start;
      while (find()?.ariaDisabled !== 'false') await frame();
      const free = performance.now() - start;
      const { ends } = window as unknown as { ends: number[] };
      return { still, free, silent: Math.max(...ends) - start };
    });
    const late = 150;
    expect(times.still).toBeGreaterThan(ROLL_MS[roll] - 60);
    expect(times.still).toBeLessThan(ROLL_MS[roll] + late);
    expect(times.free).toBeGreaterThanOrEqual(times.still);
    expect(times.free).toBeLessThan(ROLL_MS[roll] + late);
    expect(times.silent).toBeGreaterThan(ROLL_MS[roll] - 250);
    expect(times.silent).toBeLessThan(ROLL_MS[roll] + 30);
  });
}

/** Where the dice are while they roll over the table, in die sizes from the middle of `around`. */
const rolling = (page: Page, around: string, moments: number[]) =>
  page.evaluate(
    ({ around, moments }) => {
      const box = document.querySelector(around)?.getBoundingClientRect() as DOMRect;
      return moments.map((moment) => {
        for (const animation of document.getAnimations()) {
          animation.pause();
          animation.currentTime = moment;
        }
        return [...document.querySelectorAll('.die-body')].map((body) => {
          const { x, y, width, height } = body.getBoundingClientRect();
          const size = (body as HTMLElement).offsetWidth;
          return {
            x: (x + width / 2 - box.x - box.width / 2) / size,
            y: (y + height / 2 - box.y - box.height / 2) / size,
            aside: box.width / 2 / size,
            isHeld: !body.closest('.die-moving'),
          };
        });
      });
    },
    { around, moments },
  );
/** From here on all dice of a long throw roll, so their middles are where you see them. */
const MOMENTS = Array.from({ length: 12 }, (_, index) => 1500 + index * 70);

for (const [look, theme] of Object.entries(LOOKS)) {
  for (const [width, height] of [
    [360, 640],
    [390, 844],
    [1280, 800],
  ] as const) {
    test(`dice roll where the dice of this roll lie: ${look}, ${width} x ${height}`, async ({
      page,
    }, { project }) => {
      test.skip(project.name !== 'laptop', 'Sets its own size');
      await page.setViewportSize({ width, height });
      await page.goto(`${DEV}?case=turn&theme=${theme}&roll=long`);
      // The second time other dice are held, and in Lounge all lie somewhere else.
      for (const [die, count] of [
        [1, 3],
        [4, 4],
      ] as const) {
        await button(page, new RegExp(`^Die ${die}`)).click();
        await button(page, 'Roll').click();
        await expect(page.locator('.die-moving')).toHaveCount(count);
        const all = await rolling(
          page,
          look === 'lounge' ? '.lounge-tray' : '.studio-floor',
          MOMENTS,
        );
        for (const five of all) {
          const dice = five.filter(({ isHeld }) => !isHeld);
          const held = five.filter(({ isHeld }) => isHeld);
          expect(dice).toHaveLength(count);
          for (const [index, { x, y, aside }] of dice.entries()) {
            if (look === 'lounge') expect(Math.hypot(x, y)).toBeLessThan(TRAY_ROOM + 0.35);
            else {
              expect(Math.abs(x)).toBeLessThan(aside - 0.4);
              // In Lounge they are on the rail.
              for (const other of held) {
                expect(Math.hypot(x - other.x, y - other.y)).toBeGreaterThan(0.85);
              }
            }
            for (const other of dice.slice(index + 1)) {
              expect(Math.hypot(x - other.x, y - other.y)).toBeGreaterThan(0.9);
            }
          }
        }
        await page.evaluate(() => document.getAnimations().map((each) => each.play()));
        await expect(page.locator('.die-moving')).toHaveCount(0);
        await expect(button(page, /worth/).first()).toBeVisible();
      }
    });
  }
}

test('a saved roll rolls for as long as was chosen too', async ({ page }) => {
  await page.goto(`${DEV}?case=saved&roll=long`);
  await button(page, 'Use saved roll').click();
  await expect(page.locator('.die-moving').first()).toBeAttached();
  const time = await page.evaluate(() =>
    Math.max(...document.getAnimations().map(({ effect }) => Number(effect?.getTiming().duration))),
  );
  expect(time).toBeGreaterThan(2000);
});

test('a slow phone still shows the dice at once', async ({ page }, { project }) => {
  test.skip(project.name !== 'phone', 'Only for a phone');
  await page.goto(`${DEV}?case=turn&theme=wine&roll=long`);
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const times = await page.evaluate(async () => {
    const isRoll = ({ textContent }: Element) => textContent?.trim() === 'Roll';
    const start = performance.now();
    [...document.querySelectorAll('button')].find(isRoll)?.click();
    await new Promise((then) => requestAnimationFrame(() => requestAnimationFrame(then)));
    return performance.now() - start;
  });
  // Nobody feels a tenth of a second. The rest is for a busy computer.
  expect(times).toBeLessThan(400);
});
