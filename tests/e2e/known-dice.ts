import type { Page } from '@playwright/test';

declare global {
  interface Window {
    nextDice: number[];
  }
}

/** The page for developers, which the built app does not contain. See playwright.config.ts. */
export const DEV = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4719) + 1000}/dev/game.html`;

/**
 * Lets the test choose the dice and shortens the waits, in its own browser only. The app has no way
 * to do this. Dice come from calls for one random byte; ids ask for 16, and stay random.
 */
export async function knownDice(page: Page) {
  await page.addInitScript(() => {
    window.nextDice = [];
    const real = crypto.getRandomValues.bind(crypto);
    let other = 1;
    crypto.getRandomValues = ((array: Uint8Array<ArrayBuffer>) => {
      if (array.length !== 1) return real(array);
      other = (other * 48271) % 2147483647;
      array[0] = (window.nextDice.shift() ?? (other % 6) + 1) - 1;
      return array;
    }) as typeof crypto.getRandomValues;
    const later = window.setTimeout;
    const quick = (then: TimerHandler, ms = 0) => later(then, ms < 2000 ? ms / 20 : ms);
    window.setTimeout = quick as typeof setTimeout;
  });
}

export const nextDice = (page: Page, ...dice: number[]) =>
  page.evaluate((faces) => window.nextDice.push(...faces), dice);

/** The big button, when it can be used. */
export const button = (page: Page, name: string | RegExp) =>
  page.locator('[aria-disabled=false]').and(page.getByRole('button', { name }));

/** Starts a game with this many people and bots, in a browser that has no game yet. */
export async function startWith(
  page: Page,
  { people = 1, bots = 0, savedRolls = false }: Record<string, number | boolean>,
) {
  await page.getByRole('button', { name: 'Players and bots' }).click();
  await page.getByRole('button', { name: 'Remove Bot Dot' }).click();
  for (let more = 1; more < Number(people); more++) {
    await page.getByRole('button', { name: 'Add a person' }).click();
  }
  for (let more = 0; more < Number(bots); more++) {
    await page.getByRole('button', { name: 'Add a bot' }).click();
  }
  if (savedRolls) await page.getByRole('checkbox', { name: 'Save unused rolls' }).check();
  await page.getByRole('button', { name: 'Start' }).click();
}

/** From the start or from a game, and back again. */
export async function chooseTheme(page: Page, theme: string) {
  const menu = page.getByRole('button', { name: 'Menu' });
  const settings = page.getByRole('button', { name: 'Settings' });
  await menu.or(settings).waitFor();
  if (await menu.isVisible()) await menu.click();
  await settings.click();
  await page.getByRole('radio', { name: new RegExp(`^${theme},`, 'i') }).check();
  await page.getByRole('button', { name: 'Back' }).click();
}

/** What is saved on this device. */
export const saved = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ game: Record<string, unknown>; finished: number }>((resolve) => {
        const request = indexedDB.open('games');
        request.onsuccess = () => {
          const database = request.result;
          const from = database.transaction(['current', 'finished']);
          const current = from.objectStore('current').get('game');
          const count = from.objectStore('finished').count();
          from.oncomplete = () => {
            database.close();
            resolve({ game: current.result, finished: count.result });
          };
        };
      }),
  );
