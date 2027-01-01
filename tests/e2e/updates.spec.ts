import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { Update } from '../../src/platform/android-updates.ts';
import { button, startWith } from './known-dice.ts';

/** What the Android app says about new versions. Here the test plays the Android side. */

declare global {
  interface Window {
    calls: { method: string; options: unknown }[];
    tell(update: Update): void;
  }
}

const NOTHING: Update = {
  next: null,
  isApk: false,
  isAllowed: true,
  isLooking: false,
  result: null,
  failed: null,
  isJustBack: false,
  isLow: false,
};

async function open(page: Page, update: Partial<Update> = {}) {
  await page.addInitScript(
    (first) => {
      window.calls = [];
      let update = first;
      const listeners: ((update: Update) => void)[] = [];
      window.tell = (next) => {
        update = next;
        for (const listener of listeners) listener(next);
      };
      const methods = ['status', 'look', 'use', 'allow', 'ready'];
      // What the Android side puts there before the page starts.
      Object.assign(window, {
        androidBridge: { postMessage: () => {} },
        Capacitor: {
          PluginHeaders: [
            {
              name: 'Updates',
              methods: [
                ...methods.map((name) => ({ name, rtype: 'promise' })),
                { name: 'addListener', rtype: 'callback' },
                { name: 'removeListener', rtype: 'callback' },
              ],
            },
          ],
          nativePromise: async (plugin: string, method: string, options: unknown) => {
            if (plugin !== 'Updates') return;
            window.calls.push({ method, options });
            return method === 'status' ? update : undefined;
          },
          nativeCallback: (_: string, method: string, _options: unknown, tell: () => void) => {
            if (method === 'addListener') listeners.push(tell);
            return 'id';
          },
        },
      });
    },
    { ...NOTHING, ...update },
  );
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
}
const tell = (page: Page, update: Partial<Update>) =>
  page.evaluate((next) => window.tell(next), { ...NOTHING, ...update });
const calls = (page: Page, method: string) =>
  page.evaluate((name) => window.calls.filter((call) => call.method === name), method);
const openAbout = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'About' }).click();
};
const news = (page: Page) => page.getByRole('status');

test('it says what the storage answered, each time and with its own version', async ({ page }) => {
  await open(page);
  await openAbout(page);
  const text = await page
    .getByText(/Version \d/)
    .first()
    .textContent();
  const version = text?.match(/\d+\.\d+\.\d+/)?.[0];
  await expect
    .poll(() => calls(page, 'ready'))
    .toEqual([{ method: 'ready', options: { version, answer: 'none' } }]);
  await page.goBack();
  await page.goBack();
  await startWith(page, {});
  await expect
    .poll(async () => (await calls(page, 'ready')).at(-1)?.options)
    .toEqual({ version, answer: 'ready' });
});

test('a storage that does not work is told too', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new Error('No storage');
    };
  });
  await open(page).catch(() => {});
  await expect
    .poll(async () => (await calls(page, 'ready')).at(-1)?.options)
    .toMatchObject({ answer: 'no-storage' });
});

test('a new version waits on the start, and never shows in a game', async ({ page }) => {
  await open(page);
  await expect(page.getByText(/new version/)).toBeHidden();
  await startWith(page, { bots: 1 });
  await expect(button(page, 'Roll')).toBeVisible();
  await tell(page, { next: '9.0.0' });
  await expect(page.getByText(/new version/)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Restart now' })).toBeHidden();
  await page.goBack();
  await expect(news(page)).toHaveText(/There is a new version\./);
  await page.getByRole('button', { name: 'Restart now' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => calls(page, 'use')).toHaveLength(1);
});

test('a roll that is not saved yet holds the restart back', async ({ page }) => {
  await open(page, { next: '9.0.0' });
  await startWith(page, { bots: 1 });
  await expect(button(page, 'Roll')).toBeVisible();
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await button(page, 'Roll').click();
  await expect(page.getByText(/cannot be saved|Cannot save/i).first()).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: 'Restart now' }).click();
  await page.waitForTimeout(1500);
  expect(await calls(page, 'use')).toEqual([]);
});

test('someone who is on another page by then is not taken away from it', async ({ page }) => {
  await open(page, { next: '9.0.0' });
  await page.evaluate(() => {
    // Both before the app knows that everything is saved.
    for (const name of ['Restart now', 'Settings']) {
      const all = [...document.querySelectorAll('button')];
      all.find((one) => one.textContent?.trim() === name)?.click();
    }
  });
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await calls(page, 'use')).toEqual([]);
});

const ON_THE_START: [string, Partial<Update>, RegExp, string | null][] = [
  [
    'an app that may not install',
    { next: '9.0.0', isApk: true, isAllowed: false },
    /asks, only once/,
    'Allow updates',
  ],
  ['an app to install', { next: '9.0.0', isApk: true }, /closes the app/, 'Update'],
  ['a "No"', { next: '9.0.0', isApk: true, result: 'no' }, /^Not updated/, 'Update'],
  [
    'a refusal of Android',
    { next: '9.0.0', isApk: true, result: 'not-installed' },
    /did not install/,
    'Update',
  ],
  ['a full phone', { result: 'space' }, /too full/, null],
  [
    'a version that failed',
    { failed: '9.0.0', isJustBack: true },
    /^Version 9.0.0 did not start/,
    null,
  ],
];
for (const [name, update, text, press] of ON_THE_START) {
  test(`the start says what to do with ${name}`, async ({ page }) => {
    await open(page, update);
    await expect(news(page).getByText(text)).toBeVisible();
    const buttons = news(page).getByRole('button');
    await expect(buttons).toHaveCount(press ? 1 : 0);
    if (!press) return;
    await expect(buttons).toHaveText(press);
    expect((await buttons.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await buttons.click();
    const method = press === 'Allow updates' ? 'allow' : 'use';
    await expect.poll(() => calls(page, method)).toHaveLength(1);
  });
}

test('a version that failed long ago is no news on the start', async ({ page }) => {
  await open(page, { failed: '9.0.0' });
  await expect(page.getByText(/did not start/)).toBeHidden();
});

const IN_ABOUT: [Partial<Update>, RegExp][] = [
  [{ isLooking: true }, /^Looking/],
  [{ result: 'newest' }, /^You have the newest version/],
  [{ next: '9.0.0', result: 'newest' }, /^Version 9.0.0 is here/],
  [{ result: 'connection' }, /date of this phone/],
  [{ result: 'refused' }, /not right/],
  [{ result: 'space' }, /too full/],
  [{ result: 'too-old' }, /needs a newer Android/],
  [{ failed: '9.0.0' }, /did not start. Look again/],
  [{}, /^$/],
];
test('About has a button to look, and says how it went', async ({ page }) => {
  await open(page);
  await openAbout(page);
  const look = page.getByRole('button', { name: 'Look for a new version' });
  await look.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => calls(page, 'look')).toHaveLength(1);
  for (const [update, text] of IN_ABOUT) {
    await tell(page, update);
    await expect(news(page)).toHaveText(text);
  }
  await tell(page, { isLooking: true });
  await expect(look).toHaveAttribute('aria-disabled', 'true');
  await look.click({ force: true });
  expect(await calls(page, 'look')).toHaveLength(1);
  await tell(page, { isLow: true });
  await expect(page.getByText(/almost full/)).toBeVisible();
});

test('a browser says nothing of this, and has no button for it', async ({ page }) => {
  await page.goto('/');
  await openAbout(page);
  await expect(page.getByText(/Version \d/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Look for a new version' })).toBeHidden();
});
