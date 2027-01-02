import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { button, DEV } from './known-dice.ts';

// Made-up states of the screens, on the page for developers.

/** For each look a theme, and the sizes where something else changes. */
const SIZES = [
  ['ember', 360, 640],
  ['ember', 390, 844],
  ['ember', 1000, 700],
  ['ember', 1024, 640],
  ['ember', 1024, 768],
  ['ember', 1280, 720],
  ['ember', 1280, 800],
  ['wine', 360, 640],
  ['wine', 390, 844],
  ['wine', 1000, 700],
  ['wine', 1024, 640],
  ['wine', 1280, 800],
] as const;
const STUDIO = ['ember', 'cobalt', 'citrus', 'blush', 'night'];
const LOUNGE = ['wine', 'felt', 'ocean', 'smoke'];

// Every test sets its own size.
test.beforeEach(({ browserName: _ }, info) => {
  test.skip(info.project.name !== 'laptop');
});

async function show(page: Page, query: string) {
  await page.goto(`${DEV}?${query}`);
  await expect(page.getByRole('main')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const line = (page: Page, text: string | RegExp) => page.getByRole('main').getByText(text);
/** What the page asked of the session and the storage. */
const asked = (page: Page) =>
  page.evaluate(() => (window as unknown as { asked: unknown[] }).asked);

async function caseNames(page: Page): Promise<string[]> {
  await page.goto(DEV);
  const links = await page.getByRole('link', { name: /ember/ }).all();
  return Promise.all(links.map(async (link) => (await link.innerText()).split(' ')[0] ?? ''));
}

async function openCards(page: Page) {
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'All scorecards' }).click();
  await expect(page.getByRole('dialog', { name: 'All scorecards' })).toBeVisible();
}

/** What does not fit, is cut, lies on something else or is too small to tap. */
const faults = (page: Page) =>
  page.evaluate(() => {
    const wrong: string[] = [];
    const root = document.documentElement;
    if (root.scrollHeight > innerHeight || root.scrollWidth > innerWidth) wrong.push('scrolls');
    const isShown = (element: Element) =>
      element.checkVisibility({ visibilityProperty: true }) &&
      !element.closest('.unseen, [inert]') &&
      element.getBoundingClientRect().width > 0;
    const named = (element: Element) => `${element.className} "${element.textContent?.trim()}"`;
    // A dialog covers the rest.
    const shown = document.querySelector('dialog') ?? document;
    const targets = [...shown.querySelectorAll('button, input, select, summary')].filter(isShown);
    for (const target of targets) {
      const { left, top, right, bottom, width, height } = target.getBoundingClientRect();
      if (width < 44 || height < 44) wrong.push(`small: ${named(target)} ${width} x ${height}`);
      if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) {
        wrong.push(`outside: ${named(target)}`);
      }
      // Where you tap it, nothing else gets the tap.
      for (const [x, y] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
      ] as const) {
        const hit = document.elementFromPoint(left + x * width, top + y * height);
        if (hit && !target.contains(hit) && !hit.contains(target)) {
          wrong.push(`covered: ${named(target)} by ${named(hit)}`);
        }
      }
      for (const other of targets) {
        if (other === target) continue;
        const box = other.getBoundingClientRect();
        const wide = Math.min(right, box.right) - Math.max(left, box.left);
        const high = Math.min(bottom, box.bottom) - Math.max(top, box.top);
        if (wide > 1 && high > 1) wrong.push(`on each other: ${named(target)}, ${named(other)}`);
      }
    }
    // Two texts next to each other, and a text and the edge of what holds it.
    const texts = [...shown.querySelectorAll('.app *')].filter(
      (element) =>
        isShown(element) &&
        [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim()),
    );
    const boxes = texts.flatMap((element) =>
      [...element.childNodes]
        .filter((node) => node.nodeType === 3 && node.textContent?.trim())
        .map((node) => {
          const range = document.createRange();
          range.selectNode(node);
          // Of a name that ends in dots, only what shows.
          const isCut = getComputedStyle(element).textOverflow === 'ellipsis';
          const box = (isCut ? element : range).getBoundingClientRect();
          // Dots come when less than a pixel is missing.
          if (isCut && range.getBoundingClientRect().width > box.width + 0.1) {
            wrong.push(`cut: ${named(element)}`);
          }
          return { element, box };
        }),
    );
    for (const { element, box } of boxes) {
      const picture = element.closest('svg')?.getBoundingClientRect();
      // The size of a text in a picture is in the units of that picture. Its edges cut it.
      const isCut = picture
        ? box.left < picture.left || box.right > picture.right
        : element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 0;
      if (isCut) wrong.push(`cut: ${named(element)}`);
      if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) {
        wrong.push(`text outside: ${named(element)}`);
      }
      const holder = element.closest('.lounge-pill')?.getBoundingClientRect();
      if (holder && (box.left < holder.left || box.right > holder.right)) {
        wrong.push(`over the edge: ${named(element)}`);
      }
      for (const other of boxes) {
        if (element.contains(other.element) || other.element.contains(element)) continue;
        const wide = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
        const high = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
        // A line of text has some room above and below its letters.
        if (wide > -2 && high > 0.15 * (box.height + other.box.height))
          wrong.push(`touch: ${named(element)}, ${named(other.element)}`);
      }
    }
    for (const group of document.querySelectorAll('.studio-others, .lounge-pills, thead')) {
      const names = [...group.querySelectorAll('.player-name')].map((name) => name.textContent);
      if (new Set(names).size < names.length) wrong.push(`the same name twice: ${names}`);
    }
    const bars = [...document.querySelectorAll('.die[aria-pressed=true] .die-bar')];
    const edge =
      document.querySelector('.studio-button')?.getBoundingClientRect().top ?? innerHeight;
    if (bars.some((bar) => bar.getBoundingClientRect().bottom > edge - 2)) {
      wrong.push('the bar of a held die touches the button');
    }
    return wrong;
  });

/** Twelve of the widest letters end in dots in a narrow place. The sign has the whole name. */
async function faultsWith(page: Page, name: string) {
  const found = await faults(page);
  const isWide = name === 'widest-names' || name === 'six-emoji';
  return isWide ? found.filter((each) => !/^cut|^the same/.test(each)) : found;
}

for (const [theme, width, height] of SIZES) {
  test(`everything in a game fits in ${theme} at ${width} x ${height}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    for (const name of await caseNames(page)) {
      await show(page, `case=${name}&theme=${theme}`);
      expect.soft(await faultsWith(page, name), name).toEqual([]);
    }
  });

  test(`all scorecards, a selected row and the start fit in ${theme} at ${width} x ${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await show(page, `case=joker&theme=${theme}`);
    await button(page, /^Large straight, worth/).click();
    expect.soft(await faults(page), 'selected').toEqual([]);
    for (const name of ['high-scores', 'joker', 'six-names', 'six-alike', 'six-emoji']) {
      await show(page, `case=${name}&theme=${theme}`);
      await openCards(page);
      expect.soft(await faultsWith(page, name), `all scorecards of ${name}`).toEqual([]);
    }
    await show(page, `open=broken&theme=${theme}`);
    expect.soft(await faults(page), 'start').toEqual([]);
    await show(page, `open=no-storage&theme=${theme}`);
    expect.soft(await faults(page), 'trouble').toEqual([]);
  });
}

/** The pages around the game, with six long names. */
const PAGES = ['start', 'setup', 'settings', 'guide', 'about', 'statistics&finished=both'];
/** What else the page with statistics can show. */
const STATISTICS = [
  'none',
  'nobody',
  'unreadable',
  'one',
  'alone',
  'without',
  'before',
  'high',
  'no-storage',
].map((finished) => `statistics&finished=${finished}`);

/**
 * Shows a page on a screen that is high enough for all of it, because these pages scroll. Not on a
 * laptop: higher than wide it would get the layout of a phone.
 */
async function showWhole(page: Page, name: string, width: number, height: number, theme: string) {
  await page.setViewportSize({ width, height });
  await show(page, `case=six-names&page=${name}&theme=${theme}`);
  const all = await page.evaluate(() =>
    Math.max(
      ...[...document.querySelectorAll('.menu-page, .menu-paper')].map((part) => part.scrollHeight),
    ),
  );
  if (height > width) await page.setViewportSize({ width, height: Math.max(height, all) });
}

for (const [theme, width, height] of [
  ['ember', 360, 640],
  ['ember', 390, 844],
  ['ember', 1280, 800],
  ['wine', 360, 640],
  ['wine', 1280, 800],
] as const) {
  test(`the pages around the game fit in ${theme} at ${width} x ${height}`, async ({ page }) => {
    for (const name of [...PAGES, ...STATISTICS]) {
      await showWhole(page, name, width, height, theme);
      const found = await faults(page);
      const wrong = width > height ? found.filter((each) => !/outside/.test(each)) : found;
      expect.soft(wrong, name).toEqual([]);
    }
    await page.setViewportSize({ width, height });
    await show(page, `case=six-names&theme=${theme}`);
    await page.getByRole('button', { name: 'Menu' }).click();
    expect.soft(await faults(page), 'menu').toEqual([]);
    await show(page, `case=six-names&page=start&theme=${theme}`);
    await page.getByRole('button', { name: 'New game' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect.soft(await faults(page), 'the question').toEqual([]);
  });
}

/** The lowest contrast of the texts on the screen, against what is really behind them. */
const lowContrast = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const read = (colour: string) => {
      if (!canvas) throw new Error('No canvas');
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = colour;
      canvas.fillRect(0, 0, 1, 1);
      return [...canvas.getImageData(0, 0, 1, 1).data];
    };
    const light = (colour: string) => {
      const [red = 0, green = 0, blue = 0] = read(colour).map((part) => {
        const value = part / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const behind = (element: Element | null): string[] => {
      if (!element) return ['#ffffff'];
      for (const style of [getComputedStyle(element, '::before'), getComputedStyle(element)]) {
        // Nothing there, or something small next to the text, such as the number of a step.
        if (style.content === 'none') continue;
        if (Number.parseFloat(style.width) < element.clientWidth / 2) continue;
        if (Number.parseFloat(style.height) < element.clientHeight / 2) continue;
        const gradient = style.backgroundImage.match(/rgba?\([^)]*\)/g);
        if (gradient) return gradient;
        if (read(style.backgroundColor)[3] === 255) return [style.backgroundColor];
      }
      // This one lies on the floor, and is not in it.
      const isOnFloor = element.matches('.studio-wide > .studio-button');
      return behind(isOnFloor ? document.querySelector('.studio-floor') : element.parentElement);
    };
    const wrong = new Set<string>();
    for (const element of document.querySelectorAll('.app *')) {
      const hasText = [...element.childNodes].some(
        (node) => node.nodeType === 3 && node.textContent?.trim(),
      );
      if (!hasText || element.closest('.unseen') || !element.checkVisibility()) continue;
      const text = light(getComputedStyle(element).color);
      for (const ground of behind(element).map(light)) {
        const [low, high] = [text, ground].sort((a, b) => a - b) as [number, number];
        const contrast = (high + 0.05) / (low + 0.05);
        if (contrast < 4.5) {
          wrong.add(`${element.className} "${element.textContent}" ${contrast.toFixed(2)}`);
        }
      }
    }
    return [...wrong];
  });

for (const [themes, width, height] of [
  [STUDIO, 360, 640],
  [STUDIO, 1280, 800],
  [LOUNGE, 360, 640],
] as const) {
  test(`every text has enough contrast in ${themes} at ${width} x ${height}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    for (const theme of themes) {
      for (const name of ['turn', 'joker', 'pass', 'choose', 'end', 'end-shared']) {
        await show(page, `case=${name}&theme=${theme}`);
        if (name === 'joker') await button(page, /^Large straight, worth/).click();
        expect.soft(await lowContrast(page), `${name} in ${theme}`).toEqual([]);
      }
      await show(page, `case=joker&theme=${theme}`);
      await openCards(page);
      expect.soft(await lowContrast(page), `all scorecards in ${theme}`).toEqual([]);
      await show(page, `open=broken&theme=${theme}`);
      expect.soft(await lowContrast(page), `start in ${theme}`).toEqual([]);
    }
  });
}

for (const [width, height] of [
  [390, 844],
  [1280, 800],
] as const) {
  test(`the pages around the game have enough contrast in every theme at ${width} x ${height}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    for (const theme of [...STUDIO, ...LOUNGE]) {
      for (const name of PAGES) {
        await showWhole(page, name, width, height, theme);
        expect.soft(await lowContrast(page), `${name} in ${theme}`).toEqual([]);
      }
    }
  });
}

test('the first tap selects a row, and it can be taken back', async ({ page }) => {
  await show(page, 'case=alone');
  const fives = button(page, /^Fives, worth 15/);
  await fives.click();
  await expect(button(page, 'Score 15')).toBeVisible();
  await button(page, /^Threes, worth 3/).click();
  await expect(button(page, 'Score 3')).toBeVisible();
  await button(page, /^Threes/).click();
  await expect(button(page, /^Roll/)).toBeVisible();
  await fives.click();
  await page.keyboard.press('Escape');
  await expect(button(page, /^Roll/)).toBeVisible();
  await fives.click();
  await button(page, /^Die 1/).click();
  await expect(button(page, /^Roll/)).toBeVisible();
  expect(await asked(page)).toEqual([{ type: 'hold', held: [true, false, false, false, false] }]);
});

test('in Studio on a laptop the big button comes right after the rows', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await show(page, 'case=alone');
  const score = button(page, 'Score 15');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await button(page, /^Fives, worth/).focus();
  await page.keyboard.press('Enter');
  for (let tabs = 0; tabs < 13; tabs++) {
    await page.keyboard.press('Tab');
    if (await score.evaluate((element) => element === document.activeElement)) break;
    // Only the rows below it come first, and never a die or the menu.
    await expect(page.locator('.cards :focus')).toHaveAttribute('aria-label', /, (scored|worth) /);
  }
  await expect(score).toBeFocused();
});

test('a long message about the last score and the dice are never under the big button', async ({
  page,
}) => {
  const phone = await page.context().newCDPSession(page);
  // A message that still moves is not in its place.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  /** Looks at `part` on phones of all heights, with and without bars. */
  const fits = async (part: string, name: string) => {
    for (const [width, height, top, bottom] of [
      [360, 640, 0, 0],
      [390, 844, 0, 0],
      [360, 640, 24, 48],
      [390, 844, 24, 48],
      [390, 844, 47, 34],
      ...[660, 690, 720, 750, 780, 810].map((height) => [360, height, 24, 24] as const),
    ] as const) {
      await page.setViewportSize({ width, height });
      await phone.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, bottom } });
      const boxes = await page.evaluate((part) => {
        const boxOf = (each: string) => {
          const { top, bottom } = (document.querySelector(each) as Element).getBoundingClientRect();
          return { top, bottom };
        };
        return { part: boxOf(part), line: boxOf('.studio-line'), button: boxOf('.studio-button') };
      }, part);
      const where = `${name} at ${width} x ${height} with bars of ${top} and ${bottom}`;
      expect(boxes.part.bottom, where).toBeLessThanOrEqual(boxes.button.top);
      expect(boxes.part.top, where).toBeGreaterThanOrEqual(boxes.line.bottom);
      expect(boxes.button.bottom, where).toBeLessThanOrEqual(height - bottom);
    }
  };
  await page.setViewportSize({ width: 360, height: 640 });
  await show(page, 'case=six-names');
  await fits('.studio-dice', 'the dice');
  for (const name of ['Bo', 'Christopher', 'M'.repeat(12), 'W'.repeat(12)]) {
    await page.setViewportSize({ width: 360, height: 640 });
    await show(page, `case=joker&oneTap&name=${name}`);
    await button(page, /^Large straight, worth/).click();
    await expect(page.locator('.studio-sign')).toContainText(
      `${name} scored 40 + 100 in Large straight`,
    );
    await fits('.studio-sign', name);
  }
});

test('with one tap a row scores at once', async ({ page }) => {
  await show(page, 'case=alone&oneTap');
  await button(page, /^Fives, worth 15/).click();
  expect(await asked(page)).toEqual([{ type: 'score', row: 'fives' }]);
});

test('on a laptop the whole line of a row can be tapped', async ({ page }) => {
  await show(page, 'case=alone');
  await page.getByRole('rowheader', { name: 'Fives' }).click();
  await expect(button(page, 'Score 15')).toBeVisible();
});

test('a row that a joker may not use says why', async ({ page }) => {
  await show(page, 'case=joker-with-0');
  await expect(line(page, 'This Yahtzee is a joker')).toBeVisible();
  const { width } = page.viewportSize() ?? { width: 0 };
  expect(width).toBeGreaterThan(1000);
  await expect(page.getByRole('button', { name: /blocked/ })).toHaveCount(0);
  await show(page, 'case=joker-first');
  await button(page, 'Chance, blocked by the joker rules').click();
  await expect(line(page, 'A joker goes in Fives first')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('A joker goes in Fives first');
  expect(await asked(page)).toEqual([]);
});

test('each problem in a game says what to do', async ({ page }) => {
  await show(page, 'case=no-storage');
  await expect(line(page, 'Cannot save yet. Keep the app open.')).toBeVisible();
  await button(page, 'Try again').click();
  expect(await asked(page)).toEqual(['tryAgain']);
  await expect(page.getByRole('status')).toHaveText('Cannot save yet. Keep the app open.');
  await show(page, 'case=elsewhere');
  await expect(page.getByRole('status')).toHaveText('This game went on in another tab.');
  await show(page, 'case=bot');
  await button(page, 'Faster').click();
  expect(await asked(page)).toEqual(['hurry']);
});

for (const [theme, font] of [
  ['ember', 'Geist Variable'],
  ['wine', 'Outfit Variable'],
] as const) {
  test(`${theme} has its font, a dot for each roll that is left, and dice that hurry a bot`, async ({
    page,
  }) => {
    await show(page, `case=bot&theme=${theme}`);
    await expect(page.getByRole('main')).toHaveCSS('font-family', new RegExp(`^"${font}"`));
    const dots = await page
      .locator('.rolls i')
      .evaluateAll((all) => all.map((dot) => getComputedStyle(dot).opacity === '1'));
    expect(dots).toEqual([true, true, false]);
    await page.locator('.die').first().click({ force: true });
    expect(await asked(page)).toEqual(['hurry']);
  });
}

test('the start opens when there is no game, and says so when one cannot be opened', async ({
  page,
}) => {
  await show(page, 'open=none');
  await expect(page.getByRole('button', { name: /^Play\b/ })).toBeVisible();
  await show(page, 'open=broken');
  await expect(line(page, 'There is an older game that cannot be opened.')).toBeVisible();
  await show(page, 'open=newer');
  await expect(line(page, 'from a newer version of this app')).toBeVisible();
  await show(page, 'open=no-storage&open=none');
  await expect(page.getByRole('heading', { name: 'Cannot save' })).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Yahtzee' })).toBeVisible();
});

test('a game that cannot start says why, and nobody loses what they chose', async ({ page }) => {
  const play = () => page.getByRole('button', { name: /^Play\b/ }).click();
  await show(page, 'open=none&start=no-storage');
  await play();
  await expect(page.getByRole('heading', { name: 'Cannot save' })).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(line(page, 'Round 1 of 13')).toBeVisible();
  const [first, second] = await asked(page);
  expect(second).toEqual(first);
  expect(first).toMatchObject({ replaces: null, setup: { you: 0, seats: { length: 2 } } });

  await show(page, 'open=none&start=newer&open=newer');
  await play();
  await expect(page.getByRole('heading', { name: 'Update first' })).toBeVisible();

  // Another tab started a game. It is not replaced, and not opened without asking.
  await show(page, 'case=alone&page=setup&open=none&start=game-on');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('button', { name: 'Go on Round 8 of 13' })).toBeVisible();
});

test('what cannot be saved stands only where it was asked, and going back is possible', async ({
  page,
}) => {
  const title = page.getByRole('heading', { level: 1 });
  const tap = (name: string) => page.getByRole('button', { name }).click();
  await show(page, 'case=turn&page=setup&open=ready&open=no-storage&start=no-storage');
  for (const answer of ['Keep playing', 'End it and start new']) {
    await tap('Start');
    await tap(answer);
    await expect(title).toHaveText('Cannot save');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.goBack();
    await expect(title).toHaveText('New game');
  }

  // Another tab started a game, and then it cannot be read.
  await show(page, 'case=alone&page=setup&open=none&start=game-on&open=no-storage');
  await tap('Start');
  await expect(title).toHaveText('Cannot save');
  await tap('Try again');
  await expect(title).toHaveText('New game');
  await tap('Start');
  await expect(page.getByRole('dialog', { name: 'End the game that is on?' })).toBeVisible();
});

test('without a game, its page is the start', async ({ page }) => {
  await show(page, 'page=game&open=none');
  await expect(page.getByRole('button', { name: /^Play\b/ })).toBeVisible();
});

test('after the end you can choose who plays next', async ({ page }) => {
  await show(page, 'case=end');
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New game');
  await expect(page.getByRole('listitem')).toHaveCount(6);
});

test('after the end the same game comes again, unless someone changed the next one', async ({
  page,
}) => {
  await show(page, 'case=end-alone');
  await expect(page.getByRole('button', { name: 'Same game again' })).toBeVisible();
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Add a bot' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('button', { name: 'Players and bots' })).toContainText('Bot Dot');
  await show(page, 'case=end-alone&next');
  await page.getByRole('button', { name: 'Play next game' }).click();
  await expect(line(page, 'Round 1 of 13')).toBeVisible();
  expect(await asked(page)).toMatchObject([
    { replaces: null, setup: { seats: { length: 2 }, withSavedRolls: true } },
  ]);
});

test('a next game that cannot be kept is still played', async ({ page }) => {
  await show(page, 'case=end-alone&page=start&full');
  await page.getByRole('checkbox', { name: 'Save unused rolls' }).check();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(line(page, 'Round 1 of 13')).toBeVisible();
  expect(await asked(page)).toMatchObject([{ setup: { withSavedRolls: true } }]);
});

const answer = (page: Page) =>
  page.evaluate(() => (window as unknown as { answer(): void }).answer());

test('a game that opens late does not take you away from where you went', async ({ page }) => {
  const title = page.getByRole('heading', { level: 1 });
  await show(page, 'case=turn&page=setup&slow=open');
  await answer(page);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await expect(line(page, 'Opening your game')).toBeVisible();
  await page.goBack();
  await expect(title).toHaveText('New game');
  await answer(page);
  // Long enough for the answer to do something wrong.
  await page.waitForTimeout(200);
  await expect(title).toHaveText('New game');
});

test('a start that takes long does not take you away from where you went', async ({ page }) => {
  const title = page.getByRole('heading', { level: 1 });
  await show(page, 'case=turn&page=setup&slow=start');
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'End it and start new' }).click();
  await expect(line(page, 'Opening your game')).toBeVisible();
  await page.goBack();
  await expect(title).toHaveText('New game');
  await answer(page);
  await page.getByRole('button', { name: 'Back' }).click();
  // The new game is there, and waits.
  await expect(page.getByRole('button', { name: 'Go on Round 1 of 13' })).toBeVisible();
  await page.goForward();
  await expect(title).toHaveText('New game');
});

/** How much paper flies right now. It goes away by itself, so waiting for none proves nothing. */
const paper = (page: Page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll('.celebration i')].filter((i) => i.checkVisibility()).length,
  );

test('with less motion a Yahtzee has words but no paper, and no dice fly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await show(page, 'case=yahtzee-comes');
  await button(page, /^Roll/).click();
  await expect(line(page, 'Yahtzee!')).toBeVisible();
  expect(await paper(page)).toBe(0);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

for (const theme of ['ember', 'wine']) {
  test(`a Yahtzee is celebrated in ${theme} when it is rolled, and not when its game is opened`, async ({
    page,
  }) => {
    await show(page, `case=joker&theme=${theme}`);
    await page.waitForTimeout(200);
    expect(await paper(page)).toBe(0);
    await show(page, `case=yahtzee-comes&theme=${theme}`);
    await button(page, /^Roll/).click();
    await expect(line(page, 'Yahtzee!')).toHaveCount(0);
    await expect(page.locator('.celebration i').first()).toBeAttached();
    await expect(line(page, 'Yahtzee!')).toBeVisible();
    await expect(page.locator('.celebration')).toHaveCount(0);
  });
}

test('the dice of a bot that hurries do not fly, and nothing is celebrated', async ({ page }) => {
  await show(page, 'case=bot-starts');
  await page.evaluate(() => {
    const flying = { ever: false };
    Object.assign(window, { flying });
    new MutationObserver(() => {
      if (document.querySelector('.die-moving')) flying.ever = true;
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  await button(page, 'Faster').click();
  await expect(page.getByRole('button', { name: /^Die 3: 5/ })).toBeVisible();
  await expect(line(page, 'Hurrying')).toBeVisible();
  await expect(line(page, 'Yahtzee!')).toBeVisible();
  await page.waitForTimeout(100);
  expect(await paper(page)).toBe(0);
  const flying = () => (window as unknown as { flying: { ever: boolean } }).flying.ever;
  expect(await page.evaluate(flying)).toBe(false);
});

test('there is paper when a person wins, but not for a bot or a game that was over', async ({
  page,
}) => {
  const finish = async (name: string) => {
    await show(page, `case=${name}`);
    await button(page, /^Chance, worth/).click();
    await button(page, /^Score/).click();
  };
  await finish('you-win');
  await expect(page.getByRole('heading', { name: 'You win' })).toBeFocused();
  await expect(page.locator('.celebration')).toHaveCount(1);
  await finish('bot-wins');
  await expect(page.getByRole('heading', { name: 'Bot Dot wins' })).toBeFocused();
  expect(await paper(page)).toBe(0);
  await show(page, 'case=end');
  await expect(page.getByRole('heading', { name: 'Player 6 wins' })).toBeVisible();
  expect(await paper(page)).toBe(0);
});

test('a tap next to a die does not hold it', async ({ page }) => {
  for (const theme of ['ember', 'wine']) {
    await show(page, `case=turn&theme=${theme}`);
    const wrong = await page.evaluate(() => {
      const found: string[] = [];
      for (let y = 2; y < innerHeight; y += 8) {
        for (let x = 2; x < innerWidth; x += 8) {
          const die = document.elementFromPoint(x, y)?.closest('.die');
          const box = die?.getBoundingClientRect();
          // A die that lies at an angle has corners outside its box.
          if (!box || Math.abs(x - box.x - box.width / 2) < 0.8 * box.width) continue;
          found.push(`${die?.ariaLabel} at ${x}, ${y}`);
        }
      }
      return found;
    });
    expect(wrong, theme).toEqual([]);
  }
});

test('two taps right after each other hold two dice', async ({ page }) => {
  await show(page, 'case=alone');
  await page.evaluate(() => {
    for (const die of [...document.querySelectorAll<HTMLElement>('.die')].slice(0, 2)) die.click();
  });
  const held = [true, true, false, false, false];
  expect((await asked(page)).at(-1)).toEqual({ type: 'hold', held });
});

for (const theme of ['ember', 'wine']) {
  test(`all scorecards open from the menu and from the others in ${theme}, and close again`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await show(page, `case=turn&theme=${theme}`);
    const cards = page.getByRole('dialog', { name: 'All scorecards' });
    for (const open of [
      () => openCards(page),
      () => page.getByRole('button', { name: /^All scorecards/ }).click(),
    ]) {
      await open();
      await page.keyboard.press('Escape');
      await expect(cards).toHaveCount(0);
      await open();
      await expect(cards.getByRole('row', { name: 'Total' })).toContainText('96');
      await cards.getByRole('button', { name: 'Back to the game' }).click();
      await expect(cards).toHaveCount(0);
    }
  });
}

for (const theme of ['ember', 'wine']) {
  test(`dice that fly in do not make the page wider in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    // The path of a throw is made up with this. Now every die comes from far on the right.
    await page.addInitScript(() => Object.assign(Math, { random: () => 0.99 }));
    await show(page, `case=first&theme=${theme}`);
    await button(page, /^Roll/).click();
    const widest = await page.evaluate(async () => {
      let [most, flying] = [0, 0];
      const end = performance.now() + 1000;
      while (performance.now() < end) {
        most = Math.max(most, document.documentElement.scrollWidth);
        flying = Math.max(flying, document.querySelectorAll('.die-moving').length);
        await new Promise(requestAnimationFrame);
      }
      return { most, flying };
    });
    expect(widest).toEqual({ most: 360, flying: 5 });
  });
}
