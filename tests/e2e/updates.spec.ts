import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import type { Update } from '../../src/platform/android-updates.ts';
import { button, chooseTheme, startWith } from './known-dice.ts';
import { setText, unreadable } from './large-text.ts';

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
  mayInstall: true,
  isSearching: false,
  result: null,
  failed: null,
  hasGoneBack: false,
  isAlmostFull: false,
};

async function open(page: Page, update: Partial<Update> = {}, first = 'Settings') {
  await page.addInitScript(
    (now) => {
      window.calls = [];
      let update = now;
      const listeners: ((update: Update) => void)[] = [];
      window.tell = (next) => {
        update = next;
        for (const listener of listeners) listener(next);
      };
      const methods = ['status', 'search', 'useNext', 'askPermission', 'report'];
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
  await expect(page.getByRole('button', { name: first })).toBeVisible();
}
const tell = (page: Page, update: Partial<Update>) =>
  page.evaluate((next) => window.tell(next), { ...NOTHING, ...update });
const calls = (page: Page, method: string) =>
  page.evaluate((name) => window.calls.filter((call) => call.method === name), method);
const openAbout = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'About' }).click();
  // A page that opens takes the focus. Before that, a key would go nowhere.
  await expect(page.getByRole('heading', { name: 'About' })).toBeFocused();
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
    .poll(() => calls(page, 'report'))
    .toEqual([{ method: 'report', options: { version, storage: 'none' } }]);
  await page.goBack();
  await page.goBack();
  await startWith(page, {});
  await expect
    .poll(async () => (await calls(page, 'report')).at(-1)?.options)
    .toEqual({ version, storage: 'ready' });
});

test('a storage that does not work is told too', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new Error('No storage');
    };
  });
  await open(page, {}, 'Try again');
  await expect
    .poll(async () => (await calls(page, 'report')).at(-1)?.options)
    .toMatchObject({ storage: 'no-storage' });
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
  // A page that opens takes the focus.
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.getByRole('button', { name: 'Restart now' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => calls(page, 'useNext')).toHaveLength(1);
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
  expect(await calls(page, 'useNext')).toEqual([]);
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
  expect(await calls(page, 'useNext')).toEqual([]);
});

const ON_THE_START: [string, Partial<Update>, RegExp, string | null][] = [
  [
    'an app that may not install',
    { next: '9.0.0', isApk: true, mayInstall: false },
    /First let this app install it/,
    'Allow updates',
  ],
  ['an app to install', { next: '9.0.0', isApk: true }, /closes the app/, 'Update'],
  ['a "No"', { next: '9.0.0', isApk: true, result: 'declined' }, /^Not updated/, 'Update'],
  ['a refusal of Android', { result: 'not-installed' }, /did not install.* in About/, null],
  ['a full phone', { result: 'full' }, /too full/, null],
  [
    'an app that is here on a full phone',
    { next: '9.0.0', isApk: true, result: 'full' },
    /too full.* try again/,
    'Update',
  ],
  [
    'a version that is here on a full phone',
    { next: '9.0.0', result: 'full' },
    /^There is a new version/,
    'Restart now',
  ],
  [
    'a version that failed',
    { failed: '9.0.0', hasGoneBack: true },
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
    const method = press === 'Allow updates' ? 'askPermission' : 'useNext';
    await expect.poll(() => calls(page, method)).toHaveLength(1);
  });
}

for (const press of ['Update', 'Allow updates']) {
  test(`when nothing can be saved, "${press}" is there too`, async ({ page }) => {
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new Error('No storage');
      };
    });
    await open(page, { next: '9.0.0', isApk: true, mayInstall: press === 'Update' }, 'Try again');
    await expect(page.getByRole('heading', { name: 'Cannot save' })).toBeVisible();
    await page.getByRole('button', { name: press }).click();
    const method = press === 'Update' ? 'useNext' : 'askPermission';
    await expect.poll(() => calls(page, method)).toHaveLength(1);
  });
}

for (const theme of ['ember', 'wine']) {
  test(`on a small phone the news leaves room for everything on the start in ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await open(page, { next: '9.0.0', isApk: true, mayInstall: false });
    await chooseTheme(page, theme);
    await startWith(page, { bots: 1 });
    await page.goBack();
    await expect(page.getByRole('button', { name: /^Go on/ })).toBeVisible();
    for (const name of ['Allow updates', /^New game/, 'How to play']) {
      await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    }
  });
}

test('with large text the news can be read, on the start and in About', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'Only the browser of a phone makes text larger');
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page, { next: '9.0.0', isApk: true, mayInstall: false, isAlmostFull: true });
  await setText(page, 200);
  expect(await unreadable(page)).toEqual([]);
  await openAbout(page);
  expect(await unreadable(page)).toEqual([]);
});

test('a version that failed long ago is no news on the start', async ({ page }) => {
  await open(page, { failed: '9.0.0' });
  await expect(page.getByText(/did not start/)).toBeHidden();
});

const IN_ABOUT: [Partial<Update>, RegExp][] = [
  [{ isSearching: true }, /^Looking/],
  [{ result: 'newest' }, /^You have the newest version/],
  [{ next: '9.0.0', result: 'newest' }, /^Version 9.0.0 is here/],
  [{ result: 'connection' }, /date of this phone/],
  [{ result: 'refused' }, /not right/],
  [{ result: 'full' }, /too full/],
  [{ result: 'old-android' }, /needs a newer Android/],
  [{ failed: '9.0.0' }, /did not start. Look again/],
  [{ failed: '9.0.0', result: 'newest' }, /did not start. Look again/],
  [{ result: 'not-installed' }, /did not install.* Look again/],
  [{}, /^$/],
];
test('About has a button to look, and says how it went', async ({ page }) => {
  await open(page);
  await openAbout(page);
  const look = page.getByRole('button', { name: 'Look for a new version' });
  await look.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => calls(page, 'search')).toHaveLength(1);
  for (const [update, text] of IN_ABOUT) {
    await tell(page, update);
    await expect(news(page)).toHaveText(text);
  }
  await tell(page, { isSearching: true });
  await expect(look).toHaveAttribute('aria-disabled', 'true');
  await look.click({ force: true });
  expect(await calls(page, 'search')).toHaveLength(1);
  await tell(page, { isAlmostFull: true });
  await expect(page.getByText(/almost full/)).toBeVisible();
});

test('a browser says nothing of this, and has no button for it', async ({ page }) => {
  await page.goto('/');
  await openAbout(page);
  await expect(page.getByText(/Version \d/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Look for a new version' })).toBeHidden();
});
