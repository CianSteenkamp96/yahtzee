import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { button, chooseTheme, DEV, knownDice, startWith } from './known-dice.ts';

// A phone or a browser can make text larger, and only text. Nothing may be cut off then.
// Only the browser of a phone does what `text-size-adjust` says. Every test sets its own size.
test.beforeEach(({ browserName: _ }, info) => {
  test.skip(info.project.name !== 'phone');
});

async function show(page: Page, query: string, percent: number) {
  await page.goto(`${DEV}?${query}`);
  await expect(page.getByRole('main')).toBeVisible();
  await setText(page, percent);
  await page.evaluate(() => document.fonts.ready);
}

async function setText(page: Page, percent: number) {
  // Not in a style element, because the built app refuses one.
  await page.evaluate((percent) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`* { -webkit-text-size-adjust: ${percent}% !important; }`);
    document.adoptedStyleSheets = [sheet];
  }, percent);
  await expect(page.locator('.larger-text')).toHaveCount(percent > 100 ? 1 : 0);
  await expect(page.locator('.large-text')).toHaveCount(percent > 130 ? 1 : 0);
}

/**
 * Every text that nobody can read in full, also not by scrolling: next to the screen, under something
 * else, cut, or over the edge of what it stands on. And points that are broken into lines.
 */
const unreadable = (page: Page) =>
  page.evaluate((width) => {
    const wrong = new Set<string>();
    // A phone zooms out when the page is too wide, and then `innerWidth` grows with it.
    const widest = Math.max(innerWidth, document.documentElement.scrollWidth);
    if (widest > width) wrong.add(`the page is ${widest} wide`);
    // So that the browser also finds a text that lets taps through.
    const style = document.createElement('style');
    style.textContent =
      '.app :not(.celebration, .celebration *, .die *) { pointer-events: auto !important }';
    document.head.append(style);
    const shown = document.querySelector('dialog[open]') ?? document.querySelector('.app');
    if (!shown) return ['nothing'];
    for (const part of document.querySelectorAll('.menu-page')) {
      if (part.scrollWidth > part.clientWidth) wrong.add(`${part.className} scrolls sideways`);
    }
    const walk = document.createTreeWalker(shown, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const element = node.parentElement as HTMLElement;
      if (!node.textContent?.trim() || element.closest('.unseen, option, svg')) continue;
      if (!element.checkVisibility({ visibilityProperty: true })) continue;
      const named = `${element.className || element.tagName} "${node.textContent.trim()}"`;
      const range = document.createRange();
      range.selectNodeContents(node);
      const unseen = new Set([...range.getClientRects()].keys());
      if (/^[\d+][\d+/\s]*$/.test(node.textContent.trim()) && unseen.size > 1) {
        wrong.add(`broken into lines: ${named}`);
      }
      for (const block of ['center', 'start', 'end'] as const) {
        if (unseen.size === 0) break;
        element.scrollIntoView({ block });
        for (const [index, line] of [...range.getClientRects()].entries()) {
          const [middle, end] = [line.left + line.width / 2, line.right - 2];
          const sees = [line.left + 2, middle, end].every((x) => {
            if (x < 0 || x > width) return false;
            const hit = document.elementFromPoint(x, line.top + line.height / 2);
            return hit && (element.contains(hit) || hit.closest('label')?.contains(element));
          });
          if (sees) unseen.delete(index);
        }
      }
      if (unseen.size > 0) wrong.add(`cannot be read: ${named}`);
      if (element.scrollWidth > element.clientWidth + 1 && element.matches('.player-name')) {
        wrong.add(`cut: ${named}`);
      }
      const text = range.getBoundingClientRect();
      const holder = element.closest('button, .points-worth, .lounge-line, .stats-filter span');
      const box = holder?.getBoundingClientRect() ?? text;
      // A line of text has some room above and below its letters.
      const spare = 0.15 * Number.parseFloat(getComputedStyle(element).fontSize);
      if (
        text.left < box.left ||
        text.right > box.right ||
        text.top < box.top - spare ||
        text.bottom > box.bottom + spare
      ) {
        wrong.add(`over the edge: ${named}`);
      }
    }
    style.remove();
    return [...wrong];
  }, page.viewportSize()?.width ?? 0);

/** Like `unreadable`. Up to 130 % six names stand side by side as always: what ends in dots then, may. */
async function wrongAt(page: Page, percent: number) {
  if (percent > 130) return unreadable(page);
  await setText(page, 100);
  const before = new Set((await unreadable(page)).filter((each) => /player-name/.test(each)));
  await setText(page, percent);
  return (await unreadable(page)).filter((each) => !before.has(each));
}

const GAMES = [
  'first',
  'turn',
  'alone',
  'joker',
  'joker-first',
  'saved',
  'choose',
  'six-names',
  'six-names-pass',
  'six-names-bot',
  'widest-names',
  'two-alike',
  'three-alike',
  'bot',
  'no-storage',
  'elsewhere',
  'high-scores',
  'end-alone',
  'six-names-end',
  'end-high',
  'end-shared',
];
const PAGES = [
  'start',
  'setup',
  'settings',
  'guide',
  'about',
  ...['none', 'one', 'both', 'high', 'no-storage'].map((name) => `statistics&finished=${name}`),
];

for (const theme of ['ember', 'wine']) {
  for (const [width, height, percent] of [
    [360, 640, 130],
    [360, 640, 135],
    [360, 640, 200],
    [390, 844, 200],
    // A phone on its side.
    [844, 390, 200],
  ] as const) {
    test(`everything can be read in ${theme} at ${width} x ${height} with text at ${percent} %`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      for (const name of GAMES) {
        await show(page, `case=${name}&theme=${theme}`, percent);
        expect.soft(await wrongAt(page, percent), name).toEqual([]);
        // Up to 130 % a game does not scroll. The page after it may.
        const more = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        if (percent <= 130 && !/end/.test(name)) expect.soft(more, name).toBe(0);
      }
      for (const name of PAGES) {
        await show(page, `case=six-names&page=${name}&theme=${theme}`, percent);
        expect.soft(await unreadable(page), name).toEqual([]);
      }
      await show(page, `open=broken&theme=${theme}`, percent);
      expect.soft(await unreadable(page), 'a note on the start').toEqual([]);
      await show(page, `open=no-storage&theme=${theme}`, percent);
      expect.soft(await unreadable(page), 'trouble').toEqual([]);

      await show(page, `case=joker&theme=${theme}`, percent);
      await button(page, /^Large straight, worth/).click();
      expect.soft(await wrongAt(page, percent), 'selected').toEqual([]);
      // Six players: long names, short names, and totals of four digits. And few with long names.
      for (const name of ['six-names', 'bot', 'high-scores', 'two-alike', 'three-alike']) {
        await show(page, `case=${name}&theme=${theme}`, percent);
        await page.getByRole('button', { name: 'Menu' }).click();
        await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
        expect.soft(await unreadable(page), 'menu').toEqual([]);
        await page.getByRole('button', { name: 'All scorecards', exact: true }).click();
        await expect(page.getByRole('dialog', { name: 'All scorecards' })).toBeVisible();
        expect.soft(await wrongAt(page, percent), `all scorecards of ${name}`).toEqual([]);
      }
    });
  }

  test(`with large text the big button and the focus stay in view in ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await show(page, `case=alone&theme=${theme}`, 200);
    const roll = button(page, /^Roll/);
    await expect(roll).toBeInViewport({ ratio: 1 });
    // One by one: a browser brings a row that is far away to the middle.
    const rows = await page.locator('.studio-row, .lounge-tile').and(page.locator('button')).all();
    expect(rows).toHaveLength(13);
    for (const row of rows) {
      await row.focus();
      await expect(roll).toBeInViewport({ ratio: 1 });
      const isFree = await row.evaluate((element) => {
        const { left, top, bottom, width } = element.getBoundingClientRect();
        return [top + 2, bottom - 2].every((y) =>
          element.contains(document.elementFromPoint(left + width / 2, y)),
        );
      });
      expect(isFree, `${await row.getAttribute('aria-label')}`).toBe(true);
    }
  });

  test(`text that gets larger during a game changes the layout in ${theme}, and back`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await show(page, `case=alone&theme=${theme}`, 130);
    // As before, so the screen does not scroll.
    const high = () => page.evaluate(() => document.documentElement.scrollHeight);
    expect(await high()).toBe(640);
    expect.soft(await unreadable(page)).toEqual([]);
    await setText(page, 200);
    await setText(page, 100);
    expect(await high()).toBe(640);
  });

  test(`with large text names are in full in ${theme} when there are two or three`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    const names = () =>
      page.locator('.player-name:visible').evaluateAll((all) => {
        const shown = all.filter((name) => name.closest('dialog, .app'));
        return shown.map((name) => [name.textContent, name.nextElementSibling?.textContent]);
      });
    for (const name of ['two-alike', 'three-alike']) {
      await show(page, `case=${name}&theme=${theme}`, 200);
      for (const isOpen of [false, true]) {
        if (isOpen) {
          await page.getByRole('button', { name: 'Menu' }).click();
          const cards = page.getByRole('dialog').getByRole('button', { name: 'All scorecards' });
          await cards.click();
          await expect(page.getByRole('dialog', { name: 'All scorecards' })).toBeVisible();
        }
        const shown = await names();
        expect(shown.length).toBeGreaterThan(1);
        for (const [short, full] of shown) expect(short).toBe(full);
      }
    }
  });

  test(`with large text a screen reader finds every name above its column in ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    for (const [query, table] of [
      ['case=six-names-end', '.cards'],
      ['case=six-names&page=statistics&finished=both', '.stats-table'],
    ] as const) {
      await show(page, `${query}&theme=${theme}`, 200);
      const columns = (row: string) =>
        page
          .locator(`${table} ${row}`)
          .first()
          .evaluate((element) => {
            const cells = [...element.children];
            return cells.filter((cell) => cell.checkVisibility({ visibilityProperty: true }))
              .length;
          });
      expect(await columns('thead tr'), table).toBe(await columns('tbody tr'));
    }
  });

  test(`with large text the names stay above all scorecards in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    const isAtTop = async () => {
      const total = page.locator('.cards-total:visible').last();
      await total.evaluate((row) => row.scrollIntoView({ block: 'center' }));
      const name = page.locator('.cards:visible .player-name').last();
      await expect(name).toBeInViewport({ ratio: 1 });
      return name.evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(left + width / 2, top + height / 2));
      });
    };
    await show(page, `case=six-names-end&theme=${theme}`, 200);
    expect(await isAtTop()).toBe(true);
    await show(page, `case=six-names&theme=${theme}`, 200);
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'All scorecards' }).click();
    await expect(page.getByRole('dialog', { name: 'All scorecards' })).toBeVisible();
    expect(await isAtTop()).toBe(true);
  });
}

/** Touches the middle of it, as a finger does. Playwright itself would scroll it into view first. */
async function touch(page: Page, place: Locator) {
  const { x, y, width, height } = (await place.boundingBox()) as DOMRect;
  await page.touchscreen.tap(x + width / 2, y + height / 2);
}
/** What a part of the screen hides above its top or under the big button, in px. */
const hidden = (page: Page, part: string) =>
  page.evaluate((part) => {
    const { top, bottom } = (document.querySelector(part) as Element).getBoundingClientRect();
    const button = document.querySelector('.studio-button, .lounge-button') as Element;
    const end = Math.min(innerHeight, button.getBoundingClientRect().top);
    return Math.round(Math.max(0, -top, bottom - end));
  }, part);
const shakeIt = (page: Page) =>
  page.evaluate(async () => {
    for (let index = 0; index < 8; index++) {
      const acceleration = { x: index % 2 ? 22 : -22, y: 0, z: 0 };
      window.dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration }));
      await new Promise((then) => setTimeout(then, 100));
    }
  });
const watchScrolls = (page: Page) =>
  page.evaluate(() => {
    const scrolls: (string | undefined)[] = [];
    Object.assign(window, { scrolls });
    const real = window.scrollBy.bind(window);
    window.scrollBy = ((how: ScrollToOptions) => {
      scrolls.push(how.behavior);
      real(how);
    }) as typeof window.scrollBy;
  });
const scrolls = (page: Page) =>
  page.evaluate(() => (window as unknown as { scrolls: string[] }).scrolls);

for (const [theme, width, height, percent] of [
  ['wine', 360, 640, 150],
  ['wine', 360, 640, 200],
  ['wine', 390, 844, 200],
  ['ember', 360, 640, 200],
] as const) {
  test(`who scrolled down sees the next turn and every roll in ${theme} at ${width} x ${height} with text at ${percent} %`, async ({
    page,
  }) => {
    const dice = theme === 'wine' ? '.lounge-table' : '.studio-area';
    const bigButton = page.locator('.studio-button, .lounge-button');
    await page.setViewportSize({ width, height });

    await show(page, `case=two-alike&theme=${theme}`, percent);
    const row = page.getByRole('button', { name: /^Yahtzee, worth/ });
    await row.evaluate((row) => row.scrollIntoView({ block: 'center' }));
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(100);
    await touch(page, row);
    await touch(page, bigButton);
    await expect(page.locator('main')).toContainText('Pass the phone to');
    await expect.poll(() => hidden(page, 'main h1')).toBe(0);
    await expect.poll(() => hidden(page, dice)).toBe(0);

    for (const [name, shakes] of [
      ['two-alike', false],
      ['saved', false],
      ['turn&shake', true],
    ] as const) {
      await show(page, `case=${name}&theme=${theme}`, percent);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      if (theme === 'wine') expect(await hidden(page, dice), name).toBeGreaterThan(50);
      if (shakes) await shakeIt(page);
      else await touch(page, bigButton);
      await expect.poll(() => hidden(page, dice), name).toBe(0);
    }
  });
}

for (const percent of [150, 200]) {
  test(`a roll from the top of a low page brings the dice above the big button with text at ${percent} %`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 560 });
    await show(page, 'case=two-alike&theme=wine', percent);
    expect(await hidden(page, '.lounge-table')).toBeGreaterThan(10);
    await touch(page, page.locator('.lounge-button'));
    await expect.poll(() => hidden(page, '.lounge-table')).toBe(0);
  });
}

test('on its side a page does not move for a button that is next to the dice', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 844, height: 390 });
  await show(page, 'case=two-alike&theme=wine', 200);
  await watchScrolls(page);
  await touch(page, page.locator('.lounge-button'));
  await expect(button(page, 'Roll')).toHaveCount(0);
  await expect(button(page, 'Roll')).toBeVisible();
  expect(await scrolls(page)).toEqual([]);
});

test('in Studio the dice stay in view, but not on an upright screen that is too low', async ({
  page,
}) => {
  for (const [width, height, percent, covers] of [
    [360, 500, 100, true],
    [360, 499, 100, false],
    [740, 360, 100, false],
    [360, 500, 200, true],
    [360, 499, 200, false],
  ] as const) {
    await page.setViewportSize({ width, height });
    await show(page, 'case=alone&theme=ember', percent);
    const isOver = await page.evaluate(() => {
      const [floor, paper] = ['.studio-floor', '.studio-paper'].map((part) =>
        (document.querySelector(part) as Element).getBoundingClientRect(),
      ) as [DOMRect, DOMRect];
      return floor.top < paper.bottom - 1;
    });
    expect(isOver, `${width} x ${height} at ${percent} %`).toBe(covers);
  }
});

test('who scores with one tap sees the next turn on a short screen, if the big button is not there', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 400 });
  await show(page, 'case=two-alike&oneTap&theme=wine', 100);
  await page.evaluate(() => scrollTo(0, 150));
  await expect(page.locator('.lounge-button')).not.toBeInViewport({ ratio: 1 });
  expect(await hidden(page, '.lounge-table')).toBeGreaterThan(20);
  await touch(page, page.getByRole('button', { name: /^Yahtzee, worth/ }));
  await expect(page.locator('.lounge-sign')).toContainText('Pass the phone to');
  await expect.poll(() => hidden(page, '.lounge-table')).toBe(0);
});

for (const theme of ['ember', 'wine']) {
  test(`the big button that rolls stays on a short screen in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const bigButton = page.locator('.studio-button, .lounge-button');
    for (const [width, height] of [
      [360, 480],
      [740, 360],
      [360, 400],
    ] as const) {
      await page.setViewportSize({ width, height });
      await show(page, `case=two-alike&theme=${theme}`, 100);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      for (const next of [/^Roll.*1 roll left/, /^Choose a row/]) {
        await expect(button(page, /^Roll/)).toBeVisible();
        await touch(page, bigButton);
        await expect(bigButton).toHaveAccessibleName(next);
        await expect(bigButton, `${width} x ${height}`).toBeInViewport({ ratio: 1 });
      }
    }
  });

  test(`nobody is pulled away from their card while bots play in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await knownDice(page);
    await page.goto('/');
    await chooseTheme(page, theme);
    await startWith(page, { bots: 2 });
    await setText(page, 200);
    await button(page, /^Roll/).click();
    await page.getByRole('button', { name: /^Yahtzee, worth/ }).click();
    // Scrolls down all the time, as someone who reads, and notes whose turn it is at each pull.
    await page.evaluate(() => {
      const pulls: string[] = [];
      const turns = new Set<string>();
      Object.assign(window, { pulls, turns });
      const name = () => document.querySelector('main h1 .player-name')?.textContent ?? '';
      const real = window.scrollBy.bind(window);
      window.scrollBy = ((how: ScrollToOptions) => {
        pulls.push(name());
        real(how);
      }) as typeof window.scrollBy;
      const read = () => {
        turns.add(name());
        if (name() !== 'You') scrollTo(0, document.documentElement.scrollHeight);
        requestAnimationFrame(read);
      };
      read();
    });
    await button(page, /^Score/).click();
    const title = page.locator('main h1');
    await expect(title).not.toContainText('You');
    await expect(title).toContainText('You', { timeout: 20_000 });
    await expect(button(page, /^Roll/)).toBeVisible();
    await expect.poll(() => hidden(page, 'main h1')).toBe(0);
    const { pulls, turns } = await page.evaluate(() => {
      const { pulls, turns } = window as unknown as { pulls: string[]; turns: Set<string> };
      return { pulls, turns: turns.size };
    });
    expect(turns).toBe(3);
    expect(pulls).toEqual(['You']);
  });
}

test('the page moves to the dice at once with less motion, and never where everything fits', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const scoreAndRoll = async () => {
    const row = page.getByRole('button', { name: /^Yahtzee, worth/ });
    await row.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await touch(page, row);
    await touch(page, page.locator('.lounge-button'));
    await expect(page.locator('.lounge-sign')).toContainText('Pass the phone to');
    await touch(page, page.locator('.lounge-button'));
  };
  await show(page, 'case=two-alike&theme=wine', 100);
  await watchScrolls(page);
  await scoreAndRoll();
  expect(await scrolls(page)).toEqual([]);

  for (const [reducedMotion, behaviour] of [
    ['reduce', 'instant'],
    ['no-preference', 'smooth'],
  ] as const) {
    await page.emulateMedia({ reducedMotion });
    await show(page, 'case=two-alike&theme=wine', 200);
    await watchScrolls(page);
    await scoreAndRoll();
    // A roll that comes while the page still moves asks again.
    expect(new Set(await scrolls(page))).toEqual(new Set([behaviour]));
  }
});
