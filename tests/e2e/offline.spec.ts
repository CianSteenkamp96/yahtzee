import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { button, saved, startWith } from './known-dice.ts';
import { type Site, startSite } from './site.ts';

/** The service worker in a real browser. See decision 0013. */

let site: Site;

// None of this depends on the size of the screen.
test.beforeEach(async ({ browserName: _ }, info) => {
  test.skip(info.project.name !== 'laptop');
  site = await startSite();
  site.online = await site.make('one');
});
test.afterEach(() => site?.stop());

/** What the worker in use is doing. */
const active = (page: Page) =>
  page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state);
const settings = (page: Page) => page.getByRole('button', { name: 'Settings' });
const version = (page: Page) => page.locator('html').getAttribute('data-version');
const isVersion = (page: Page, name: string) =>
  expect(page.locator('html')).toHaveAttribute('data-version', name);

const hasWorker = (page: Page) => page.evaluate(() => navigator.serviceWorker.controller !== null);
/** Opens the app and waits until it is stored. */
async function visit(page: Page) {
  await page.goto(site.address);
  await expect(settings(page)).toBeVisible();
  await expect.poll(() => hasWorker(page)).toBe(true);
}
/** Looks for a new version, and says if there is one that waits. */
const look = (page: Page) =>
  page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update().catch(() => {});
    while (registration?.installing) await new Promise((resolve) => setTimeout(resolve, 20));
    return Boolean(registration?.waiting);
  });
/** What a page notices when someone goes to another app, or comes back. */
const hide = (page: Page, isHidden = true) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, isHidden);
/** Long enough for a new version to take over, if it would. */
const aMoment = (page: Page) => page.waitForTimeout(500);

/** The stores of the worker, and how many files each has. */
const stores = (page: Page) =>
  page.evaluate(async () => {
    const counts: Record<string, number> = {};
    for (const name of await caches.keys()) {
      counts[name] = (await (await caches.open(name)).keys()).length;
    }
    return counts;
  });
const storeOf = (folder: string) => {
  const [, name] = /VERSION = "(.+?)"/.exec(readFileSync(join(folder, 'sw.js'), 'utf8')) ?? [];
  return `app-${name}`;
};
const filesIn = (folder: string) =>
  readFileSync(join(folder, 'sw.js'), 'utf8').match(/"sha256-/g)?.length ?? 0;

const aboutSays = async (page: Page, text: string) => {
  await settings(page).click();
  await page.getByRole('button', { name: 'About' }).click();
  await expect(page.getByText(text)).toBeVisible();
};
const WORKS = 'Works without a connection.';
const NEEDS = 'Needs a connection for now.';

test('after the first visit a game and every sound work without a connection', async ({
  page,
  context,
}) => {
  await visit(page);
  await page.close();
  site.isDown = true;
  const later = await context.newPage();
  await later.goto(site.address);
  await startWith(later, { bots: 1 });
  await button(later, 'Roll').click();
  await expect(button(later, /^Roll/)).toBeVisible();
  const sounds = readFileSync(join(site.online, 'sw.js'), 'utf8').match(/\/assets\/[^"]*\.wav/g);
  expect(sounds).toHaveLength(4);
  const sizes = await later.evaluate(
    (paths) =>
      Promise.all(paths.map(async (path) => (await (await fetch(path)).arrayBuffer()).byteLength)),
    sounds ?? [],
  );
  for (const size of sizes) expect(size).toBeGreaterThan(40_000);
});

test('a first visit that is cut off plays, and the next one fetches only the rest', async ({
  page,
}) => {
  // The page itself needs two.
  site.left = 9;
  await page.goto(site.address);
  await expect(settings(page)).toBeVisible();
  await aMoment(page);
  expect(await hasWorker(page)).toBe(false);
  await aboutSays(page, NEEDS);
  const files = filesIn(site.online);
  const before = (await stores(page))[storeOf(site.online)] ?? 0;
  expect(before).toBeGreaterThan(0);
  expect(before).toBeLessThan(files);

  site.left = Number.POSITIVE_INFINITY;
  site.asked = [];
  await hide(page, false);
  await expect.poll(() => hasWorker(page)).toBe(true);
  expect(site.asked.filter((path) => path !== '/sw.js')).toHaveLength(files - before);
  expect(await stores(page)).toEqual({ [storeOf(site.online)]: files });
});

test('a new version waits outside the start page, also when the app is hidden', async ({
  page,
}) => {
  await visit(page);
  await page.getByRole('button', { name: 'Change players' }).click();
  site.online = await site.make('two');
  expect(await look(page)).toBe(true);
  const staysHidden = async () => {
    await hide(page);
    await aMoment(page);
    await isVersion(page, 'one');
    await hide(page, false);
  };
  await staysHidden();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(button(page, 'Roll')).toBeVisible();
  await staysHidden();
  await page.goBack();
  await settings(page).click();
  await staysHidden();
  await page.getByRole('button', { name: 'Back' }).click();
  // A question about the game that is on.
  await page.getByRole('button', { name: /^New game/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await staysHidden();
});

test('a new version is used on a hidden start page, and the game is still there', async ({
  page,
}) => {
  await visit(page);
  await startWith(page, { bots: 1 });
  await button(page, 'Roll').click();
  await expect.poll(async () => (await saved(page)).game.step).toBe(1);
  await page.goBack();
  await page.evaluate(
    (game) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('games');
        request.onsuccess = () => {
          const writing = request.result.transaction('finished', 'readwrite');
          writing.objectStore('finished').put(game);
          writing.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      }),
    JSON.parse(readFileSync('src/session/version-1-finished.json', 'utf8')),
  );
  const before = await saved(page);
  expect(before.finished).toBe(1);
  // Something else at this address may have a store too.
  await page.evaluate(() => caches.open('other'));
  site.online = await site.make('two');
  expect(await look(page)).toBe(true);
  await aMoment(page);
  await isVersion(page, 'one');

  await hide(page);
  await isVersion(page, 'two');
  await expect(page.getByRole('button', { name: /^Go on/ })).toBeVisible();
  expect(await saved(page)).toEqual(before);
  expect(await stores(page)).toEqual({ [storeOf(site.online)]: filesIn(site.online), other: 0 });
  await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(page.getByText(/highest/i).first()).toBeVisible();
  await page.goBack();
  await aboutSays(page, WORKS);
});

test('a player who comes back before a new version took over keeps the page', async ({ page }) => {
  await visit(page);
  // This version takes over only after a second.
  site.online = await site.make('two');
  const worker = join(site.online, 'sw.js');
  writeFileSync(
    worker,
    `const skip = self.skipWaiting.bind(self);
     self.skipWaiting = () => new Promise((then) => setTimeout(then, 1000)).then(skip);
     ${readFileSync(worker, 'utf8')}`,
  );
  expect(await look(page)).toBe(true);
  await page.evaluate(() => {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      document.documentElement.dataset.changed = 'yes';
    });
  });
  await hide(page);
  await page.waitForTimeout(200);
  await hide(page, false);
  await startWith(page, { bots: 1 });
  await expect(page.locator('html')).toHaveAttribute('data-changed', 'yes');
  await hide(page);
  await aMoment(page);
  await isVersion(page, 'one');
  await hide(page, false);
  await page.goBack();
  await aMoment(page);
  await isVersion(page, 'one');
  await hide(page);
  await isVersion(page, 'two');
  await expect(page.getByRole('button', { name: /^Go on/ })).toBeVisible();
});

test('with two tabs nobody gets a new version', async ({ page, context }) => {
  await visit(page);
  await startWith(page, { bots: 1 });
  const other = await context.newPage();
  await visit(other);
  site.online = await site.make('two');
  expect(await look(other)).toBe(true);
  await hide(other);
  await aMoment(other);
  await isVersion(other, 'one');
  await isVersion(page, 'one');
  await page.close();
  await hide(other, false);
  // A tab that closes is gone only after a while.
  await expect(async () => {
    await hide(other);
    expect(await version(other)).toBe('two');
  }).toPass();
});

test('two tabs with different versions keep one game', async ({ browser }) => {
  // Without a worker each tab gets what is online.
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const older = await context.newPage();
  await older.goto(site.address);
  await startWith(older, { bots: 1 });
  await expect(button(older, 'Roll')).toBeVisible();
  site.online = await site.make('two');
  const newer = await context.newPage();
  await newer.goto(site.address);
  await isVersion(newer, 'two');
  await newer.getByRole('button', { name: /^Go on/ }).click();
  await button(newer, 'Roll').click();
  await expect.poll(async () => (await saved(newer)).game.step).toBe(1);
  const before = await saved(newer);
  await button(older, 'Roll').click();
  await expect(older.getByText(/another tab/i).first()).toBeVisible();
  await isVersion(older, 'one');
  expect(await saved(newer)).toEqual(before);
  await context.close();
});

test('half of a new version is refused', async ({ page }) => {
  await visit(page);
  const [one, two] = [site.online, await site.make('two')];
  site.mixed = { '/sw.js': two };
  expect(await look(page)).toBe(false);
  await page.reload();
  await isVersion(page, 'one');
  site.mixed = { '/': one };
  site.online = two;
  expect(await look(page)).toBe(false);
  site.mixed = {};
  expect(await look(page)).toBe(true);
});

test('a version that does not start says so, and a repaired one comes by itself', async ({
  page,
  context,
}) => {
  await visit(page);
  await startWith(page, { bots: 1 });
  site.online = await site.make('broken', 'throw new Error("This version is broken");');
  expect(await look(page)).toBe(true);
  await page.close();

  const broken = await context.newPage();
  await expect(async () => {
    await broken.goto(site.address);
    expect(await version(broken)).toBeNull();
  }).toPass();
  const text = broken.getByText('Your games are still on this device');
  await expect(text).toBeVisible({ timeout: 8000 });
  site.online = await site.make('repaired');
  await broken.reload();
  await expect.poll(() => look(broken)).toBe(true);
  await broken.close();

  const again = await context.newPage();
  await expect(async () => {
    await again.goto(site.address);
    expect(await version(again)).toBe('repaired');
  }).toPass();
  await expect(again.getByRole('button', { name: /^Go on/ })).toBeVisible();
});

const QUOTA = 250_000;
async function setQuota(context: BrowserContext, page: Page, quotaSize?: number) {
  const browser = await context.newCDPSession(page);
  const origin = new URL(site.address).origin;
  await browser.send('Storage.overrideQuotaForOrigin', { origin, quotaSize });
}

test('on a full device the app plays, and leaves the room to the games', async ({
  page,
  context,
}) => {
  await setQuota(context, page, QUOTA);
  await page.goto(site.address);
  await expect(settings(page)).toBeVisible();
  const sounds = () => new Set(site.asked.filter((path) => path.endsWith('.wav'))).size;
  await expect.poll(sounds).toBe(4);
  await aMoment(page);
  expect(await hasWorker(page)).toBe(false);
  expect(await stores(page)).toEqual({});
  await aboutSays(page, NEEDS);
});

test('a device that fills up loses nothing of the version in use', async ({ page, context }) => {
  await visit(page);
  const one = site.online;
  // The same version again, as after going back to an older one: the worker differs, its store does not.
  appendFileSync(join(one, 'sw.js'), '\n// Again.');
  const lost = await page.evaluate(async (name) => {
    const cache = await caches.open(name);
    const [sound] = (await cache.keys()).filter(({ url }) => url.endsWith('.wav'));
    await cache.delete(sound?.url ?? '');
    return (await cache.keys()).length;
  }, storeOf(one));
  await setQuota(context, page, 1000);
  expect(await look(page)).toBe(false);
  expect(await stores(page)).toEqual({ [storeOf(one)]: lost });
  await aboutSays(page, NEEDS);

  await setQuota(context, page);
  await page.reload();
  await expect.poll(() => stores(page)).toEqual({ [storeOf(one)]: lost + 1 });
});

test('what a browser threw away is fetched again when the app opens', async ({ page }) => {
  await visit(page);
  const all = await stores(page);
  await page.evaluate(async () => {
    for (const name of await caches.keys()) await caches.delete(name);
  });
  await aboutSays(page, NEEDS);
  await page.reload();
  await expect.poll(() => stores(page)).toEqual(all);
});

for (const newest of ['still coming in', 'waiting']) {
  test(`a new version does not throw away one that is ${newest}`, async ({ page }) => {
    await visit(page);
    site.online = await site.make('two');
    if (newest === 'waiting') {
      // This version takes over, and cleans up only when the one after it is complete.
      const worker = join(site.online, 'sw.js');
      writeFileSync(
        worker,
        `const listen = self.addEventListener.bind(self);
         const next = async () => {
           while (!registration.waiting) await new Promise((then) => setTimeout(then, 20));
         };
         self.addEventListener = (type, then) =>
           listen(type, type !== 'activate' ? then : (event) =>
             event.waitUntil(next().then(() => then(event))));
         ${readFileSync(worker, 'utf8')}`,
      );
    }
    expect(await look(page)).toBe(true);
    const three = await site.make('three');
    const script = /\/assets\/index-three[^"]*\.js/.exec(
      readFileSync(join(three, 'sw.js'), 'utf8'),
    );
    let release = () => {};
    site.held[script?.[0] ?? ''] = new Promise<void>((resolve) => {
      release = resolve;
    });
    site.online = three;
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      void registration?.update();
      while (!registration?.installing) await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await hide(page);
    if (newest === 'waiting') {
      await expect.poll(() => active(page)).toBe('activating');
      release();
    }
    await isVersion(page, 'two');
    release();
    await expect.poll(async () => (await stores(page))[storeOf(three)]).toBe(filesIn(three));
  });
}

test('when its store cannot be read, the worker asks the network', async ({ page }) => {
  const worker = join(site.online, 'sw.js');
  await visit(page);
  // Another version, which takes over without looking at what it has.
  writeFileSync(
    worker,
    `Cache.prototype.match = () => Promise.reject(new Error('Broken'));
     addEventListener('install', (event) => {
       event.stopImmediatePropagation();
       skipWaiting();
     });
     ${readFileSync(worker, 'utf8')}`,
  );
  await page.evaluate(async () => {
    const changed = new Promise((resolve) =>
      navigator.serviceWorker.addEventListener('controllerchange', resolve),
    );
    await (await navigator.serviceWorker.getRegistration())?.update();
    await changed;
  });
  await page.reload();
  await isVersion(page, 'one');
  await aboutSays(page, NEEDS);
});

test('a browser that refuses to store still plays', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.goto(site.address);
  await aboutSays(page, NEEDS);
  expect(errors).toEqual([]);
  await context.close();
});

test('the Android app has no worker, and knows that it needs no connection', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { Capacitor: { isNativePlatform: () => true } });
  });
  await page.goto(site.address);
  await aboutSays(page, WORKS);
  await aMoment(page);
  expect(
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
  ).toBe(0);
  expect(site.asked).not.toContain('/sw.js');
});

test('a roll that cannot be saved holds back a new version', async ({ page }) => {
  await visit(page);
  await startWith(page, { bots: 1 });
  await expect(button(page, 'Roll')).toBeVisible();
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype;
    Object.assign(window, { repair: () => Object.assign(IDBObjectStore.prototype, { put }) });
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await button(page, 'Roll').click();
  await expect(page.getByText(/cannot be saved|Cannot save/i).first()).toBeVisible();
  await page.goBack();
  await expect(settings(page)).toBeVisible();
  site.online = await site.make('two');
  expect(await look(page)).toBe(true);
  await hide(page);
  await aMoment(page);
  await isVersion(page, 'one');
  await page.evaluate(() => (window as unknown as { repair(): void }).repair());
  await expect.poll(async () => (await saved(page)).game.step, { timeout: 15_000 }).toBe(1);
  await hide(page, false);
  await hide(page);
  await isVersion(page, 'two');
});

test('a player who went on while a game was being saved keeps the page', async ({ page }) => {
  await visit(page);
  await startWith(page, { bots: 1 });
  await expect(button(page, 'Roll')).toBeVisible();
  // The storage is busy until `release`.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let isBusy = true;
        Object.assign(window, { release: () => (isBusy = false) });
        const request = indexedDB.open('games');
        request.onsuccess = () => {
          const games = request.result.transaction('current', 'readwrite').objectStore('current');
          const again = () => {
            resolve();
            if (isBusy) games.get('game').onsuccess = again;
          };
          games.get('game').onsuccess = again;
        };
      }),
  );
  await button(page, 'Roll').click();
  await page.goBack();
  await expect(settings(page)).toBeVisible();
  site.online = await site.make('two');
  expect(await look(page)).toBe(true);
  await hide(page);
  await hide(page, false);
  await settings(page).click();
  await hide(page);
  await page.evaluate(() => (window as unknown as { release(): void }).release());
  await expect.poll(async () => (await saved(page)).game.step).toBe(1);
  await aMoment(page);
  await isVersion(page, 'one');
  // It did not take over in the background either: that would remove the files of this one.
  expect(await look(page)).toBe(true);
});

test('a game that could not start holds back a new version', async ({ page }) => {
  await visit(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await page.getByRole('button', { name: /^Play/ }).click();
  await expect(page.getByText('Cannot save')).toBeVisible();
  site.online = await site.make('two');
  expect(await look(page)).toBe(true);
  await hide(page);
  await aMoment(page);
  await isVersion(page, 'one');
});

test('a setting that cannot be saved holds back a new version, and is saved with the next one', async ({
  page,
}) => {
  await visit(page);
  await page.evaluate(() => {
    const { setItem } = Storage.prototype;
    Object.assign(window, { repair: () => Object.assign(Storage.prototype, { setItem }) });
    Storage.prototype.setItem = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await settings(page).click();
  await page.getByRole('radio', { name: 'Night, Studio' }).check({ force: true });
  await expect(page.getByText('This cannot be saved')).toBeVisible();
  await page.goBack();
  site.online = await site.make('two');
  expect(await look(page)).toBe(true);
  await hide(page);
  await aMoment(page);
  await isVersion(page, 'one');
  await hide(page, false);
  await page.evaluate(() => (window as unknown as { repair(): void }).repair());
  await settings(page).click();
  await page.getByRole('checkbox', { name: 'Score with one tap' }).check();
  await expect(page.getByText('This cannot be saved')).toBeHidden();
  await page.goBack();
  await hide(page);
  await isVersion(page, 'two');
  await settings(page).click();
  await expect(page.getByRole('radio', { name: 'Night, Studio' })).toBeChecked();
});

test('after going back to an older version, a newer game is kept and never read wrongly', async ({
  page,
}) => {
  await visit(page);
  await startWith(page, { bots: 1 });
  await page.goBack();
  const change = (version: number) =>
    page.evaluate(
      (version) =>
        new Promise<void>((resolve) => {
          const request = indexedDB.open('games');
          request.onsuccess = () => {
            const writing = request.result.transaction('current', 'readwrite');
            const games = writing.objectStore('current');
            const reading = games.get('game');
            reading.onsuccess = () =>
              games.put({ ...reading.result, version, more: 'new' }, 'game');
            writing.oncomplete = () => {
              request.result.close();
              resolve();
            };
          };
        }),
      version,
    );
  await change(2);
  const newer = (await saved(page)).game;
  site.online = await site.make('older');
  expect(await look(page)).toBe(true);
  await hide(page);
  await isVersion(page, 'older');
  await expect(page.getByText('a game from a newer version')).toBeVisible();
  expect((await saved(page)).game).toEqual(newer);
  await page.getByRole('button', { name: /^Play/ }).click();
  await expect(button(page, 'Roll')).toBeVisible();
  const kept = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const request = indexedDB.open('games');
        request.onsuccess = () => {
          const all = request.result.transaction('set-aside').objectStore('set-aside').getAll();
          all.onsuccess = () => resolve(all.result);
        };
      }),
  );
  expect(kept).toEqual([newer]);
});
