import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { Lie } from '../../src/ui/lounge/lie.ts';
import { TRAY } from '../../src/ui/lounge/lie.ts';
import { between, corners } from '../../src/ui/lounge/testing.ts';
import { button, chooseTheme, DEV, knownDice, nextDice, startWith } from './known-dice.ts';

// What only Lounge has: where dice lie, how they move, and that one look takes over from the other.
// Every test sets its own size.
test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== 'laptop');
  await page.setViewportSize({ width: 360, height: 640 });
});

const show = async (page: Page, query: string) => {
  await page.goto(`${DEV}?theme=wine&${query}`);
  await expect(page.getByRole('main')).toBeVisible();
};
const startReal = async (page: Page, players: Parameters<typeof startWith>[1]) => {
  await knownDice(page);
  await page.goto('/');
  await chooseTheme(page, 'wine');
  await startWith(page, players);
};
const die = (page: Page, number: number) =>
  page.getByRole('button', { name: new RegExp(`^Die ${number}:`) });
/** Waits until no die flies or slides. */
const lieStill = (page: Page) =>
  page.waitForFunction(() =>
    document.getAnimations().every(({ playState }) => playState !== 'running'),
  );
const roll = async (page: Page, ...dice: number[]) => {
  await nextDice(page, ...dice);
  await button(page, /^Roll/).click();
  await page.waitForFunction(() => window.nextDice.length === 0);
  await expect(button(page, /worth/).first()).toBeVisible();
  await lieStill(page);
};

/** The colour behind a text or a button. */
const ground = (of: Locator) => of.evaluate((element) => getComputedStyle(element).backgroundColor);

/** The tray and the dice as they are on the screen, in pixels. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
    const tray = box('.lounge-tray') as DOMRect;
    const inside = getComputedStyle(document.querySelector('.lounge-tray') as Element, '::before');
    const radius = Number.parseFloat(inside.width) / 2;
    const middle = { x: tray.x + tray.width / 2, y: tray.y + tray.height / 2 };
    const dice = [...document.querySelectorAll('.die')].map((die) => {
      const { x, y, width, height } = die.getBoundingClientRect();
      const turn = new DOMMatrix(
        getComputedStyle(die.querySelector('.die-angle') as Element).transform,
      );
      return {
        x: x + width / 2 - middle.x,
        y: y + height / 2 - middle.y,
        angle: (Math.atan2(turn.b, turn.a) * 180) / Math.PI,
        size: (die.querySelector('.die-body') as HTMLElement).offsetWidth,
        width,
        held: die.ariaPressed === 'true',
      };
    });
    const line = box('.lounge-line');
    return {
      radius,
      dice,
      line: line && { top: line.top - middle.y, bottom: line.bottom },
      rail: box('.lounge-rail')?.top ?? 0,
    };
  });

test('dice lie free in the tray, and no line covers them, on every screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const phones = [360, 375, 390, 412, 430].flatMap((width) =>
    [640, 740, 759, 760, 932].map((height) => [width, height] as const),
  );
  const others = [
    [600, 800],
    [768, 1024],
    [799, 640],
    [800, 640],
    [1000, 700],
    [1024, 640],
    [1280, 720],
    [1280, 800],
    [1920, 1080],
  ] as const;
  for (const id of ['one', 'two', 'three']) {
    await show(page, `case=alone&id=${id}`);
    for (const [width, height] of [...phones, ...others]) {
      const where = `${id} at ${width} x ${height}`;
      await page.setViewportSize({ width, height });
      const { radius, dice } = await measure(page);
      const size = radius / TRAY;
      expect(size, where).toBeGreaterThanOrEqual(44);
      const lies: Lie[] = dice.map(({ x, y, angle }) => ({ x: x / size, y: y / size, angle }));
      for (const [index, lie] of lies.entries()) {
        expect(Math.abs((dice[index]?.width ?? 0) - size), where).toBeLessThan(0.1);
        for (const corner of corners(lie)) {
          expect(Math.hypot(...corner), where).toBeLessThan(TRAY - 0.08);
        }
        for (const other of lies.slice(index + 1)) {
          expect(between(lie, other), where).toBeGreaterThan(0.01);
        }
      }
    }
  }
  await show(page, 'case=elsewhere');
  for (const [width, height] of [...phones, ...others]) {
    await page.setViewportSize({ width, height });
    const { radius, line, rail } = await measure(page);
    expect(line?.top, `line at ${width} x ${height}`).toBeGreaterThan(radius - 0.5);
    expect(line?.bottom, `line at ${width} x ${height}`).toBeLessThanOrEqual(rail + 0.5);
  }
});

test('bars of the phone leave the dice large enough, and then the page scrolls', async ({
  page,
}) => {
  const phone = await page.context().newCDPSession(page);
  for (const [width, height, top, bottom] of [
    [360, 640, 24, 48],
    [360, 640, 40, 34],
    [390, 760, 47, 34],
    [390, 760, 59, 34],
  ] as const) {
    await page.setViewportSize({ width, height });
    await phone.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, bottom } });
    await show(page, 'case=alone');
    const where = `${width} x ${height} with ${top} and ${bottom}`;
    await expect(page.getByRole('main'), where).toHaveCSS('padding-top', `${top + 8}px`);
    for (const times of [1, 1.3]) {
      await enlarge(page, times);
      const { radius, dice } = await measure(page);
      const size = radius / TRAY;
      expect(size, `${where}, letters ${times}`).toBeGreaterThanOrEqual(44);
      expect(await outside(page), `${where}, letters ${times}`).toBeLessThanOrEqual(0);
      for (const { x, y, angle } of dice) {
        for (const corner of corners({ x: x / size, y: y / size, angle })) {
          expect(Math.hypot(...corner), where).toBeLessThan(TRAY - 0.08);
        }
      }
    }
  }
});

/** How far the tiles and the big button come outside the page, where nobody can scroll to them. */
const outside = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, scrollHeight } = document.documentElement;
    const boxes = [...document.querySelectorAll('.lounge-tile, .lounge-button')].map((element) =>
      element.getBoundingClientRect(),
    );
    return Math.max(
      ...boxes.map(({ right, bottom }) => Math.max(right - scrollWidth, bottom - scrollHeight)),
    );
  });

/** An app on Android makes all letters larger when the phone asks for it, and nothing else. */
const enlarge = (page: Page, times: number) =>
  page.evaluate((times) => {
    const texts = [...document.querySelectorAll<HTMLElement>('.app *')].filter(
      (element) =>
        !element.closest('.die') &&
        [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim()),
    );
    const sizes = texts.map((text) => Number.parseFloat(getComputedStyle(text).fontSize));
    for (const [index, text] of texts.entries()) {
      text.style.fontSize = `${times * (sizes[index] ?? 0)}px`;
    }
  }, times);

test('with letters up to 130% every name of a row can be read in full', async ({ page }) => {
  for (const [width, height] of [
    [360, 640],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const times of [1, 1.15, 1.3]) {
      await show(page, 'case=joker');
      await page.evaluate(() => document.fonts.ready);
      await enlarge(page, times);
      const where = `${times} times at ${width} x ${height}`;
      const tiles = await page.locator('.lounge-tile').evaluateAll((all) =>
        all.map((tile) => {
          const name = tile.querySelector('.lounge-tile-name') as HTMLElement;
          const range = document.createRange();
          range.selectNodeContents(name);
          const [box, text] = [tile.getBoundingClientRect(), range.getBoundingClientRect()];
          const points = tile.querySelector('.lounge-tile-points')?.getBoundingClientRect();
          return {
            name: name.textContent,
            isCut: name.scrollWidth > name.clientWidth,
            over: Math.max(
              box.left - text.left,
              text.right - box.right,
              name.getBoundingClientRect().bottom - (points?.top ?? 0),
              (points?.bottom ?? 0) - box.bottom,
            ),
          };
        }),
      );
      expect(tiles, where).toHaveLength(14);
      const unreadable = tiles.filter(({ isCut, over }) => isCut || over > 0.5);
      expect(unreadable, where).toEqual([]);
      expect(await outside(page), where).toBeLessThanOrEqual(0);
      expect((await measure(page)).radius / TRAY, where).toBeGreaterThanOrEqual(44);
      const high = await page.evaluate(() => document.documentElement.scrollHeight);
      expect(high, where).toBe(height);
    }
  }
});

test('tiles and pills show what counts now', async ({ page }) => {
  await show(page, 'case=alone');
  const [good, none, scored] = await Promise.all(
    [/^Fives, worth 15/, /^Yahtzee, worth 0/, /^Ones, scored 3/].map((name) =>
      ground(page.getByRole('button', { name })),
    ),
  );
  expect(good).not.toBe(none);
  // So a 0 that is scored is not the same as a row that gives 0 now.
  expect(none).not.toBe(scored);
  await expect(page.getByText('39 / 63', { exact: true })).toBeVisible();

  await show(page, 'case=joker');
  await expect(page.getByRole('button', { name: /^Yahtzee, scored/ })).toHaveText('Yahtzee+20050');

  await show(page, 'case=scored-0');
  const look = (name: RegExp) =>
    page.getByRole('button', { name }).evaluate((tile) => {
      const { backgroundColor, boxShadow } = getComputedStyle(tile);
      return [backgroundColor, boxShadow];
    });
  const [open, done, other] = await Promise.all(
    [/^Yahtzee, worth 0/, /^Twos, scored 0/, /^Ones, scored 3/].map(look),
  );
  expect(done).toEqual(other);
  expect(open?.[0]).not.toBe(done?.[0]);
  expect(open?.[1]).not.toBe(done?.[1]);

  await show(page, 'case=pass');
  const pills = await page
    .locator('.lounge-pill')
    .evaluateAll((all) => all.map((pill) => getComputedStyle(pill).backgroundColor));
  expect(pills).toHaveLength(6);
  expect(pills.filter((colour) => colour !== pills[0])).toEqual([pills[1]]);
  // The sign stands where the dice come.
  await expect(page.locator('.lounge-sign')).toBeVisible();
  for (const die of await page.locator('.die').all()) await expect(die).toBeHidden();
});

test('a held die goes to the rail and back, with the keyboard still on it', async ({ page }) => {
  await show(page, 'case=alone');
  const places = async () => (await measure(page)).dice;
  const before = await places();
  const second = die(page, 2);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await second.focus();
  await page.keyboard.press('Space');
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await lieStill(page);
  const slot = (await page.locator('.lounge-rail i').nth(1).boundingBox()) as DOMRect;
  const box = (await second.locator('.die-body').boundingBox()) as DOMRect;
  expect(box.x).toBeGreaterThanOrEqual(slot.x);
  expect(box.x + box.width).toBeLessThanOrEqual(slot.x + slot.width);
  expect(Math.abs(box.y + box.height / 2 - slot.y - slot.height / 2)).toBeLessThan(1);
  const held = await places();
  expect(held[1]?.angle).toBe(0);
  expect(held.toSpliced(1, 1)).toEqual(before.toSpliced(1, 1));
  await expect(second).toBeFocused();
  await page.keyboard.press('Space');
  await lieStill(page);
  expect(await places()).toEqual(before);
  await expect(second).toBeFocused();
});

/** Counts how often a die starts to slide. */
const countSlides = (page: Page) =>
  page.evaluate(() => {
    const count = { slides: 0 };
    Object.assign(window, { count });
    document.addEventListener('transitionrun', ({ target, propertyName }) => {
      const isPlace = (target as Element).matches('.lounge-die');
      if (isPlace && propertyName === 'left') count.slides++;
    });
  });
const slides = (page: Page) =>
  page.evaluate(() => (window as unknown as { count: { slides: number } }).count.slides);

test('dice slide after a hold, and only then', async ({ page }) => {
  await show(page, 'case=yahtzee-comes');
  await countSlides(page);
  await button(page, /^Roll/).click();
  await expect(page.locator('.die-moving')).toHaveCount(2);
  await expect(button(page, 'Yahtzee, worth 50')).toBeVisible();
  expect(await slides(page)).toBe(0);
  await die(page, 1).click();
  await expect(async () => expect(await slides(page)).toBe(1)).toPass();

  // Bots that hurry do not throw, and their dice do not slide to other places.
  await show(page, 'case=bot-starts');
  await countSlides(page);
  await button(page, 'Faster').click();
  await expect(die(page, 3)).not.toHaveAccessibleName(/not rolled/);
  expect(await slides(page)).toBe(0);
});

test('with less motion nothing slides or flies, also after a roll', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await show(page, 'case=yahtzee-comes');
  await countSlides(page);
  const before = (await measure(page)).dice;
  await button(page, /^Roll/).click();
  await expect(button(page, 'Yahtzee, worth 50')).toBeVisible();
  const after = (await measure(page)).dice;
  expect(after[2]).not.toEqual(before[2]);
  await die(page, 1).click();
  await expect(die(page, 1)).toHaveAttribute('aria-pressed', 'false');
  expect(await slides(page)).toBe(0);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('a throw gives other places, which stay after a hold and when the game is opened again', async ({
  page,
}) => {
  await startReal(page, {});
  await roll(page, 1, 2, 3, 4, 6);
  const first = (await measure(page)).dice;
  await die(page, 1).click();
  await roll(page, 5, 5, 5, 5);
  await expect(die(page, 1)).toHaveAccessibleName('Die 1: 1');
  const second = (await measure(page)).dice;
  for (const place of [1, 2, 3, 4]) expect(second[place]).not.toEqual(first[place]);
  expect(second[0]).toMatchObject({ held: true, angle: 0 });

  await page.reload();
  await expect(die(page, 2)).toHaveAccessibleName('Die 2: 5');
  expect((await measure(page)).dice).toEqual(second);
});

test('the keyboard goes from top to bottom, and shows where it is on a selected row', async ({
  page,
}) => {
  await show(page, 'case=alone');
  // A game opens with the focus on its title, which comes after everyone's points.
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: /^All scorecards/ })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Menu' })).toBeFocused();
  const fives = button(page, /^Fives, worth 15/);
  await fives.focus();
  await page.keyboard.press('Enter');
  await expect(fives).toHaveAccessibleName(/selected/);
  const { ring, line } = await fives.evaluate((element) => {
    const { outlineStyle, outlineWidth, outlineOffset, boxShadow } = getComputedStyle(element);
    const lines = [...boxShadow.matchAll(/(\d+)px(?=,|$)/g)].map(([, spread]) => Number(spread));
    return {
      ring:
        outlineStyle === 'solid'
          ? Number.parseFloat(outlineWidth) && Number.parseFloat(outlineOffset)
          : 0,
      line: Math.max(...lines),
    };
  });
  expect(line).toBeGreaterThan(0);
  expect(ring).toBeGreaterThan(line);
});

test('a long name fits in the tray', async ({ page }) => {
  await show(page, 'case=pass&name=Wilhelmina 2');
  const name = page.locator('.lounge-sign strong');
  const wide = await name.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getBoundingClientRect().width;
  });
  expect(wide).toBeLessThan((await measure(page)).radius * 2 * 0.9);
  expect(
    await page
      .getByRole('heading')
      .locator('.player-name')
      .evaluate((h) => h.scrollWidth - h.clientWidth),
  ).toBeLessThanOrEqual(1);
});

const isLook = (page: Page, look: string) =>
  expect(page.getByRole('main')).toHaveClass(new RegExp(`^${look}`));

test('another look during a turn loses nothing', async ({ page }) => {
  await startReal(page, { people: 2, savedRolls: true });
  await roll(page, 1, 2, 4, 6, 6);
  await button(page, 'Chance, worth 19').click();
  await button(page, 'Score 19').click();
  await expect(page.getByRole('main').getByText(/Pass the phone to\s*Player 2/)).toBeVisible();
  await roll(page, 3, 3, 5, 3, 2);
  for (const number of [1, 2, 4]) await die(page, number).click();
  const tell = async () => ({
    name: await page.getByRole('heading', { level: 1 }).textContent(),
    dice: await page
      .getByRole('button', { name: /^Die/ })
      .evaluateAll((dice) => dice.map((die) => `${die.ariaLabel} ${die.ariaPressed}`)),
    rows: await page
      .getByRole('button', { name: /worth|scored/ })
      .evaluateAll((rows) => rows.map((row) => row.ariaLabel)),
    button: await button(page, /^Roll/).textContent(),
  });
  await lieStill(page);
  const [before, places] = [await tell(), (await measure(page)).dice];
  expect(before.dice).toContain('Die 4: 3 true');
  expect(before.rows).toContain('Threes, worth 9');
  for (const [theme, look] of [
    ['ember', 'studio'],
    ['felt', 'lounge'],
    ['night', 'studio'],
    ['smoke', 'lounge'],
  ] as const) {
    await chooseTheme(page, theme);
    await isLook(page, look);
    const now = await tell();
    // Each look writes the saved rolls in its own way.
    expect({ ...now, button: now.button?.slice(0, 20) }, theme).toEqual({
      ...before,
      button: before.button?.slice(0, 20),
    });
  }
  expect((await measure(page)).dice).toEqual(places);
});

test('another look halfway a throw tells nothing early, and the turn goes on', async ({ page }) => {
  await show(page, 'case=yahtzee-comes&slow=throw');
  await button(page, /^Roll/).click();
  await expect(page.locator('.die-moving')).toHaveCount(2);
  await chooseTheme(page, 'night');
  await isLook(page, 'studio');
  await expect(page.locator('.die-moving')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /worth/ })).toHaveCount(0);
  await expect(button(page, 'Yahtzee, worth 50')).toBeVisible();
});

test("another look in a bot's turn does not stop the bot", async ({ page }) => {
  await startReal(page, { bots: 1 });
  await roll(page, 1, 2, 4, 6, 6);
  await button(page, 'Chance, worth 19').click();
  await button(page, 'Score 19').click();
  await expect(button(page, 'Faster')).toBeVisible();
  await chooseTheme(page, 'cobalt');
  await isLook(page, 'studio');
  await expect(page.getByRole('main').getByText('Your turn')).toBeVisible();
  await chooseTheme(page, 'ocean');
  await roll(page, 1, 2, 4, 6, 6);
});
