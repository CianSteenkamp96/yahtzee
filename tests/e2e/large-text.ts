import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

/** Makes the text larger as a phone does. */
export async function setText(page: Page, percent: number) {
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
export const unreadable = (page: Page) =>
  page.evaluate((viewport) => {
    const width = viewport ?? screen.width;
    const wrong = new Set<string>();
    // A phone zooms out when the page is too wide, and then `innerWidth` grows with it.
    const widest = Math.max(innerWidth, document.documentElement.scrollWidth);
    if (widest > width) wrong.add(`the page is ${widest} wide`);
    // So that the browser also finds a text that lets taps through.
    const style = new CSSStyleSheet();
    style.replaceSync(
      '.app :not(.celebration, .celebration *, .die *) { pointer-events: auto !important }',
    );
    const sheets = document.adoptedStyleSheets;
    document.adoptedStyleSheets = [...sheets, style];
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
    document.adoptedStyleSheets = sheets;
    return [...wrong];
  }, page.viewportSize()?.width);

/** What a part of the screen hides above its top or under the big button, in px. */
export const outOfView = (page: Page, part: string) =>
  page.evaluate((part) => {
    const { top, bottom } = (document.querySelector(part) as Element).getBoundingClientRect();
    const button = document.querySelector('.studio-button, .lounge-button') as Element;
    const end = Math.min(innerHeight, button.getBoundingClientRect().top);
    return Math.round(Math.max(0, -top, bottom - end));
  }, part);
