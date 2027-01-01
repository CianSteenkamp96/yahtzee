import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { button, DEV } from './known-dice.ts';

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
  await page.addStyleTag({
    content: `* { -webkit-text-size-adjust: ${percent}% !important; }`,
  });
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
  ] as const) {
    test(`everything can be read in ${theme} at ${width} x ${height} with text at ${percent} %`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      for (const name of GAMES) {
        await show(page, `case=${name}&theme=${theme}`, percent);
        expect.soft(await wrongAt(page, percent), name).toEqual([]);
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
      // Six players: long names, short names, and totals of four digits.
      for (const name of ['six-names', 'bot', 'high-scores']) {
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
}
