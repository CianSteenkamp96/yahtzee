import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { button, DEV, startWith } from './known-dice.ts';

// What went wrong in Safari's engine or in Firefox, while it was fine in Chrome. With `E2E_ENGINES=1` these
// tests also run in those two, as they do on GitHub. See playwright.config.ts.

const open = async (page: Page, query: string) => {
  await page.goto(`${DEV}?${query}`);
  await expect(page.locator('.app h1')).toBeVisible();
};

/** Checks that what stands on the floor of Studio lies between the line above it and the big button. */
async function isClear(page: Page, part: '.studio-dice' | '.studio-sign', where: string) {
  const [line, shown, button] = await page.evaluate(
    (parts) => parts.map((each) => document.querySelector(each)?.getBoundingClientRect().toJSON()),
    ['.studio-line', part, '.studio-button'],
  );
  expect(shown.bottom, `${where}: above the button`).toBeLessThanOrEqual(button.top);
  expect(shown.top, `${where}: below the line`).toBeGreaterThanOrEqual(line.bottom);
  expect(button.bottom, `${where}: in view`).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0);
}

test.describe('in Studio nothing lies on the big button', () => {
  // A message that still moves is not in its place.
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

  for (const [width, height] of [
    [375, 553], // a small iPhone, in a tab of Safari
    [390, 620],
    [360, 640],
    [390, 844],
  ] as const) {
    test(`at ${width} x ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      for (const query of ['case=turn', 'case=six-names']) {
        await open(page, query);
        await isClear(page, '.studio-dice', query);
      }
      await open(page, 'case=pass');
      await isClear(page, '.studio-sign', 'case=pass');
    });
  }

  test('in the built app', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 553 });
    await page.goto('/');
    await startWith(page, { bots: 1 });
    await expect(button(page, 'Roll')).toBeVisible();
    await isClear(page, '.studio-sign', 'before the first roll');
    await button(page, 'Roll').click();
    await expect(button(page, 'Roll')).toBeVisible();
    await isClear(page, '.studio-dice', 'after it');
  });

  for (const [width, height] of [
    [375, 553],
    [900, 420],
  ] as const) {
    test(`with large text at ${width} x ${height}, and there is always room`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, 'case=pass');
      // Only what the app measures, because not every engine lets a test make the text larger.
      await page.evaluate(() => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync('.text-ruler { font-size: 40px !important }');
        document.adoptedStyleSheets = [sheet];
      });
      await expect(page.locator('.large-text')).toBeVisible();
      await isClear(page, '.studio-sign', 'large text');
      const room = await page.locator('.studio-area').boundingBox();
      expect(room?.height).toBeGreaterThanOrEqual(90);
    });
  }
});

test.describe('with only the text made larger', () => {
  /** How large each die is, and how large the place where it stands wants it. */
  const dice = (page: Page) =>
    page.locator('.die').evaluateAll((all) =>
      all.map((die) => {
        const wanted = document.createElement('i');
        wanted.style.cssText = 'position: absolute; width: var(--die-size)';
        die.parentElement?.append(wanted);
        const sizes = [die.querySelector('.die-body'), wanted].map((each) =>
          Math.round(each?.getBoundingClientRect().width ?? 0),
        );
        wanted.remove();
        return sizes;
      }),
    );

  for (const percent of [100, 150, 200]) {
    test(`to ${percent} %, dice keep their size`, async ({
      page,
      playwright,
      browserName,
    }, info) => {
      test.skip(
        percent > 100 && ['laptop', 'webkit'].includes(info.project.name),
        'Only Firefox, and Chrome on a phone, let a test make only the text larger',
      );
      let larger = page;
      if (browserName === 'firefox') {
        const browser = await playwright.firefox.launch({
          firefoxUserPrefs: {
            'ui.textScaleFactor': percent,
            'browser.display.os-zoom-behavior': 2,
          },
        });
        larger = await browser.newPage();
      }
      await larger.setViewportSize({ width: 390, height: 844 });
      for (const query of ['case=turn', 'case=turn&theme=wine', 'page=guide', 'page=settings']) {
        await open(larger, query);
        if (browserName !== 'firefox') {
          await larger.evaluate((percent) => {
            const sheet = new CSSStyleSheet();
            sheet.replaceSync(`* { -webkit-text-size-adjust: ${percent}% !important; }`);
            document.adoptedStyleSheets = [sheet];
          }, percent);
        }
        const all = await dice(larger);
        expect(all.length).toBeGreaterThan(4);
        for (const [is, wanted] of all) expect(is, query).toBe(wanted);
      }
      await expect(larger.locator('.large-text')).toHaveCount(percent > 100 ? 1 : 0);
      if (larger !== page) await larger.context().browser()?.close();
    });
  }
});

test('two quick taps during a game never zoom, wherever they are', async ({ page }) => {
  for (const query of ['case=bot', 'case=bot&theme=wine', 'case=turn', 'case=pass&theme=wine']) {
    await open(page, query);
    const zooming = await page.evaluate(() => {
      /** A part that scrolls does not get it from what is around it, in Safari. */
      const allows = (element: Element | null): boolean => {
        if (!element) return true;
        const { touchAction, overflowX, overflowY } = getComputedStyle(element);
        if (touchAction !== 'auto') return touchAction !== 'manipulation';
        return /auto|scroll/.test(overflowX + overflowY) || allows(element.parentElement);
      };
      const found = new Set<string>();
      for (let y = 2; y < innerHeight; y += 10) {
        for (let x = 2; x < innerWidth; x += 10) {
          const hit = document.elementFromPoint(x, y);
          if (allows(hit)) found.add(`${hit?.tagName} ${hit?.className}`);
        }
      }
      return [...found];
    });
    expect(zooming, query).toEqual([]);
  }
});

test.describe('the ring around what has the focus', () => {
  /** What has the focus, and if you see that. */
  const ring = (page: Page) =>
    page.evaluate(() => {
      const element = document.activeElement as HTMLElement;
      const isSeen = getComputedStyle(element).outlineStyle !== 'none';
      return `${element.textContent}: ${isSeen ? 'ring' : 'no ring'}`;
    });
  const dialog = (page: Page) => page.getByRole('dialog');

  test('is not there in a dialog that a tap opened, until a key is used', async ({ page }) => {
    await open(page, 'case=turn');
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(dialog(page)).toBeVisible();
    expect(await ring(page)).toBe('All scorecards: no ring');
    await page.keyboard.press('Tab');
    expect(await ring(page)).toBe('Settings: ring');
    await page.keyboard.press('Shift+Tab');
    expect(await ring(page)).toBe('All scorecards: ring');
  });

  test('is there in a dialog that a key opened, and after it', async ({ page }) => {
    await open(page, 'case=turn');
    await page.getByRole('button', { name: 'Menu' }).focus();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
    expect(await ring(page)).toBe('All scorecards: ring');
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    expect(await ring(page)).toBe(': ring');
    await page.keyboard.press('Tab');
    expect(await ring(page)).toMatch(/: ring$/);
  });
});

test.describe('selecting text', () => {
  const selected = (page: Page) => page.evaluate(() => `${getSelection()}`.trim());

  test('does not happen during a game', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [query, parts] of [
      ['case=bot-starts', ['h1', '.studio-total', '.studio-row-name', '.studio-sign strong']],
      ['case=bot-starts&theme=wine', ['h1', '.lounge-pill', '.lounge-sign strong']],
      ['case=turn&theme=wine', ['.lounge-tile']],
    ] as const) {
      for (const part of parts) {
        // Again each time, because a tap hurries the bot.
        await open(page, query);
        await page.locator(part).first().dblclick({ force: true });
        expect(await selected(page), `${query} ${part}`).toBe('');
      }
    }
    await open(page, 'case=turn');
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'All scorecards', exact: true }).click();
    await page.getByRole('dialog').getByText('Full house').first().dblclick({ force: true });
    expect(await selected(page), 'the scorecards').toBe('');
    await page.keyboard.press('ControlOrMeta+a');
    expect(await selected(page)).toBe('');
  });

  test('still works where someone may want to copy, and in a name', async ({ page }) => {
    await open(page, 'page=about');
    await page.locator('.menu-body p').first().dblclick();
    expect(await selected(page)).not.toBe('');
    await open(page, 'page=setup');
    const name = page.getByRole('textbox').first();
    await name.fill('Robin');
    await name.dblclick();
    await page.keyboard.type('Kim');
    await expect(name).toHaveValue('Kim');
  });
});

test('with the keyboard, nothing of a new game stays under Start', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page, 'page=setup');
  while (await page.getByRole('button', { name: 'Add a bot', disabled: false }).count()) {
    await page.getByRole('button', { name: 'Add a bot' }).click();
  }
  await page.getByRole('heading', { level: 1 }).focus();
  const passed = new Set<string>();
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let presses = 0; presses < 30; presses++) {
      await page.keyboard.press(key);
      const { name, under } = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement;
        const foot = document.querySelector('.menu-foot') as HTMLElement;
        const isInBody = element.closest('.menu-body') !== null;
        const end = element.getBoundingClientRect().bottom;
        return {
          name: element.closest('label')?.textContent ?? element.ariaLabel,
          under: isInBody ? Math.max(0, end - foot.getBoundingClientRect().top) : 0,
        };
      });
      passed.add(`${name}`);
      expect(under, `${name}, with ${key}`).toBe(0);
    }
  }
  expect([...passed].some((name) => name.startsWith('Saved rolls'))).toBe(true);
});
