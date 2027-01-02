import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { ROLL_LENGTHS, ROLL_MS } from '../../src/ui/dice/use-throw.ts';
import { loungeGround } from '../../src/ui/lounge/lie.ts';
import { STUDIO_GROUNDS } from '../../src/ui/studio/testing.ts';
import { button, DEV, startWith } from './known-dice.ts';

// How long the dice roll. Nothing here makes the waits shorter, as the other tests do.

const { edge } = loungeGround({ roll: 'any' });
const trayEdge = 'radius' in edge ? edge.radius : 0;
const LOOKS = { studio: 'ember', lounge: 'wine' } as const;

const THROWS = [
  ...ROLL_LENGTHS.map((roll) => ({ roll, slow: 0, name: roll })),
  // So long that the session is ready before the dice lie still.
  { roll: 'longer', slow: 150, name: 'longer, on a phone that is slow to start it' },
] as const;
for (const { roll, slow, name } of THROWS) {
  test(`dice, sound and the wait end together: ${name}`, async ({ page }, { project }) => {
    test.skip(project.name !== 'phone', 'The same on a laptop');
    await page.addInitScript(
      ([chosen, slow]) => {
        localStorage.setItem('settings', JSON.stringify({ rollLength: chosen }));
        Object.assign(window, { ends: [] });
        let wasAsked = false;
        const { random } = Math;
        // Only the throw is made up with this, never the dice.
        Math.random = () => {
          const until = performance.now() + (wasAsked ? 0 : slow);
          wasAsked = true;
          while (performance.now() < until);
          return random();
        };
        // The speaker starts earlier for sound that comes out late, as it does on a busy computer.
        Object.defineProperty(AudioContext.prototype, 'outputLatency', { value: 0 });
        const { start } = AudioBufferSourceNode.prototype;
        AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
          const speed = this.playbackRate.value;
          const at = performance.now() + (when - this.context.currentTime) * 1000;
          (window as unknown as { ends: number[] }).ends.push(at + 90 / speed);
          return start.call(this, when, ...rest);
        };
      },
      [roll, slow] as const,
    );
    await page.goto('/');
    await startWith(page, {});
    await button(page, 'Roll').waitFor();
    // All in the page, because a busy computer comes back to us too late.
    const times = await page.evaluate(async () => {
      const isRoll = ({ textContent }: Element) => textContent?.startsWith('Roll');
      const find = () => [...document.querySelectorAll('button')].find(isRoll);
      /** When the page changes, not at the next frame, which can be late. */
      const when = (isSo: () => boolean) =>
        new Promise<number>((then) => {
          const look = () => {
            if (!isSo()) return;
            changes.disconnect();
            then(performance.now());
          };
          const changes = new MutationObserver(look);
          changes.observe(document.body, { attributes: true, childList: true, subtree: true });
          look();
        });
      const isMoving = () => document.querySelector('.die-moving') !== null;
      const isFree = () => find()?.ariaDisabled === 'false';
      const moves = when(isMoving);
      find()?.click();
      const start = await moves;
      const early = when(() => isMoving() && isFree()).then(() => true);
      const still = (await when(() => !isMoving())) - start;
      const free = (await when(isFree)) - start;
      const isEarly = await Promise.race([early, false]);
      const { ends } = window as unknown as { ends: number[] };
      return { still, free, isEarly, silent: Math.max(...ends) - start };
    });
    const late = 150;
    expect(times.still).toBeGreaterThan(ROLL_MS[roll] - 60);
    expect(times.still).toBeLessThan(ROLL_MS[roll] + late);
    expect(times.isEarly).toBe(false);
    expect(times.free).toBeLessThan(ROLL_MS[roll] + late);
    expect(times.silent).toBeGreaterThan(ROLL_MS[roll] - 250);
    expect(times.silent).toBeLessThan(ROLL_MS[roll] + 30);
  });
}

/** Where the dice are on the table while they roll, in die sizes from the middle of `around`. */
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
          const isHeld = !body.closest('.die-moving');
          // A die that goes up is drawn higher and larger, also when it only climbs over its edge.
          const { m11 } = new DOMMatrix(getComputedStyle(body).transform);
          const up = isHeld ? 0 : (m11 - 1) / 0.14;
          return {
            x: (x + width / 2 - box.x - box.width / 2) / size,
            y: (y + height / 2 - box.y - box.height / 2) / size + up * 0.95,
            up,
            aside: box.width / 2 / size,
            isHeld,
          };
        });
      });
    },
    { around, moments },
  );
/** From here on all dice of a long throw roll. */
const MOMENTS = Array.from({ length: 12 }, (_, index) => 1500 + index * 70);

for (const [look, theme] of Object.entries(LOOKS)) {
  for (const [width, height] of [
    [360, 640],
    [390, 844],
    [412, 915],
    [430, 932],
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
            if (look === 'lounge') expect(Math.hypot(x, y)).toBeLessThan(trayEdge + 0.35);
            else {
              expect(Math.abs(x)).toBeLessThan(aside - 0.35);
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

for (const [size, ground] of Object.entries(STUDIO_GROUNDS)) {
  test(`the unit tests use the ground that Studio has at ${size}`, async ({ page }, {
    project,
  }) => {
    test.skip(project.name !== 'phone', 'Sets its own size');
    const [width = 0, height = 0] = size.split(' x ').map(Number);
    await page.setViewportSize({ width, height });
    await page.goto(`${DEV}?case=turn`);
    await expect(page.getByRole('button', { name: /^Die 5/ })).toBeVisible();
    const measured = await page.evaluate(async () => {
      const path = '/src/ui/studio/ground.ts';
      const { studioGround } = (await import(
        path
      )) as typeof import('../../src/ui/studio/ground.ts');
      return studioGround({ dice: document.querySelector('.studio-dice') as HTMLElement });
    });
    const numbers = ({ places, edge }: typeof measured) =>
      [...places.flatMap(({ x, y }) => [x, y]), ...Object.values(edge)] as number[];
    const wanted = numbers(ground);
    for (const [index, number] of numbers(measured).entries()) {
      expect(Math.abs(number - (wanted[index] ?? 9))).toBeLessThan(0.02);
    }
  });
}

test('a die between held ones is tossed: it stays above its place, and ends on its number', async ({
  page,
}, { project }) => {
  test.skip(project.name !== 'phone', 'A laptop has room');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${DEV}?case=turn&roll=long`);
  for (const die of [1, 2, 3, 4, 5]) {
    const one = page.getByRole('button', { name: new RegExp(`^Die ${die}`) });
    if (((await one.getAttribute('aria-pressed')) === 'true') !== (die !== 2)) await one.click();
  }
  await button(page, /^Roll/).click();
  await expect(page.locator('.die-moving')).toHaveCount(1);
  const all = await rolling(page, '.studio-floor', MOMENTS);
  const heights = all.map((five) => five[1]?.up ?? 0);
  for (const five of all) {
    expect(Math.abs(five[1]?.x ?? 9)).toBeLessThan(0.05);
    // A held one beside it is drawn a tenth of a die higher.
    expect(Math.abs((five[0]?.y ?? 9) - (five[1]?.y ?? 0))).toBeLessThan(0.15);
  }
  // One that lies still has 0.
  expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.05);
  await page.evaluate(() => document.getAnimations().map((each) => each.play()));
  // On this page every die falls on 5.
  await expect(page.getByRole('button', { name: 'Die 2: 5' })).toBeVisible();
});

test('on a low phone dice in Studio can pass each other, more over the button than behind the card', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(`${DEV}?case=turn`);
  await expect(page.getByRole('button', { name: /^Die 5/ })).toBeVisible();
  const { above, below } = await page.evaluate(async () => {
    const path = '/src/ui/studio/ground.ts';
    const { studioGround } = (await import(path)) as typeof import('../../src/ui/studio/ground.ts');
    const dice = document.querySelector('.studio-dice') as HTMLElement;
    const { edge } = studioGround({ dice });
    return 'top' in edge ? { above: -edge.top, below: edge.bottom } : { above: 0, below: 0 };
  });
  // So far apart dice that meet stay. See `APART` in `roll.ts`.
  expect(above + below).toBeGreaterThan(1.35);
  expect(below).toBeGreaterThan(above);
});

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
    const isRoll = ({ textContent }: Element) => textContent?.startsWith('Roll');
    const start = performance.now();
    [...document.querySelectorAll('button')].find(isRoll)?.click();
    await new Promise((then) => requestAnimationFrame(() => requestAnimationFrame(then)));
    const time = performance.now() - start;
    return { time, moving: document.querySelectorAll('.die-moving').length };
  });
  expect(times.moving).toBeGreaterThan(0);
  // Nobody feels a tenth of a second. The rest is for a busy computer.
  expect(times.time).toBeLessThan(400);
});
