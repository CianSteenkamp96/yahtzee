import type { Page } from '@playwright/test';
import { chromium, expect, test } from '@playwright/test';
import { build } from 'vite';
import type { SavedGame, Session, View } from '../../src/session/index.ts';
import type * as Entry from './session-entry.ts';

/** The storage of a real browser. These tests call the session, without the screen. */
declare const session: typeof Entry;
declare global {
  interface Window {
    playing: Session;
  }
}

let code = '';

test.beforeAll(async () => {
  const built = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      lib: { entry: 'tests/e2e/session-entry.ts', formats: ['iife'], name: 'session' },
    },
  });
  const [output] = Array.isArray(built) ? built : [];
  code = output?.output[0].code ?? '';
});

// The storage does not depend on the size of the screen.
test.beforeEach(({ browserName: _ }, info) => {
  test.skip(info.project.name !== 'laptop');
});

async function load(page: Page): Promise<Page> {
  // An empty page of the same address, because the app would use the storage too.
  await page.route('**/empty', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto('/empty');
  await page.addScriptTag({ content: code });
  return page;
}

const start = (page: Page) =>
  page.evaluate(async () => {
    const seats = [{ kind: 'person', name: 'Ann' } as const];
    const result = await session
      .gamesOnThisDevice()
      .start({ seats, you: 0, withSavedRolls: false }, null);
    if (!result.ok) throw new Error(result.reason);
    window.playing = result.session;
  });

/** The status, and what is on the table. */
const open = (page: Page) =>
  page.evaluate(async () => {
    const result = await session.gamesOnThisDevice().open();
    if (result.status !== 'ready') return { status: result.status, dice: null };
    window.playing = result.session;
    return { status: result.status, dice: result.session.view.state.turn?.dice ?? null };
  });

/** Rolls, and gives what shows first: the dice or a problem. */
const roll = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Pick<View, 'problem'> & { dice: readonly number[] | null }>((resolve) => {
        window.playing.subscribe((view, step) => {
          if (step || view.problem) {
            resolve({ problem: view.problem, dice: view.state.turn?.dice ?? null });
          }
        });
        window.playing.act({ type: 'roll' });
      }),
  );

test('a game goes on after loading the page again', async ({ page }) => {
  await load(page);
  expect(await open(page)).toEqual({ status: 'none', dice: null });
  await start(page);
  const { dice } = await roll(page);
  expect(dice).toHaveLength(5);
  await load(page);
  expect(await open(page)).toEqual({ status: 'ready', dice });
});

test('a roll that was shown is still there after the browser crashed', async ({
  baseURL,
}, info) => {
  const profile = info.outputPath('profile');
  for (let crash = 0; crash < 3; crash++) {
    const before = await chromium.launchPersistentContext(`${profile}-${crash}`, { baseURL });
    const page = await load(await before.newPage());
    await start(page);
    // Each write takes half a second, so a roll that shows before it is written would be lost.
    await page.evaluate(() => {
      const { put } = IDBObjectStore.prototype;
      IDBObjectStore.prototype.put = function (...options) {
        const until = performance.now() + 500;
        const wait = () => {
          if (performance.now() < until) this.get('game').onsuccess = wait;
        };
        wait();
        return put.apply(this, options);
      };
    });
    const { dice } = await roll(page);
    const closed = before.waitForEvent('close');
    const browser = await before.newCDPSession(page);
    // The whole browser stops at once and saves nothing more. It cannot answer either.
    browser.send('Browser.crash').catch(() => {});
    await closed;
    const after = await chromium.launchPersistentContext(`${profile}-${crash}`, { baseURL });
    expect(await open(await load(await after.newPage()))).toEqual({ status: 'ready', dice });
    await after.close();
  }
});

test('of two tabs only one can roll', async ({ page, context }) => {
  await load(page);
  await start(page);
  const other = await load(await context.newPage());
  await open(other);
  const { dice } = await roll(page);
  expect(await roll(other)).toEqual({ problem: 'elsewhere', dice: null });
  expect(await open(other)).toEqual({ status: 'ready', dice });
});

test('every write is strict', async ({ page }) => {
  await load(page);
  const used = await page.evaluate(async () => {
    const seen: string[] = [];
    const { transaction } = IDBDatabase.prototype;
    IDBDatabase.prototype.transaction = function (...options) {
      const made = transaction.apply(this, options);
      if (made.mode === 'readwrite') seen.push(made.durability);
      return made;
    };
    const seats = [{ kind: 'person', name: 'Ann' } as const];
    await session.gamesOnThisDevice().start({ seats, you: 0, withSavedRolls: false }, null);
    return seen;
  });
  expect(used).toEqual(['strict']);
});

test('the last score is saved together with the finished game, or not at all', async ({ page }) => {
  await load(page);
  const results = await page.evaluate(async () => {
    const store = session.indexedDbStore();
    const { signal } = new AbortController();
    const save = (step: number, isOver: boolean) => {
      const game = { id: 'a', step } as SavedGame;
      const current = { game, savedBy: 'me' };
      return store.change(() => (isOver ? { current, finished: game } : { current }), signal);
    };
    await save(1, false);
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function (...options) {
      if (this.name !== 'finished') return put.apply(this, options);
      // The same key twice is an error that the browser finds only while it writes.
      this.add(options[0]);
      return this.add(options[0]);
    };
    const failed = await save(2, true);
    IDBObjectStore.prototype.put = put;
    const between = [await store.current(signal), await store.finished(signal)];
    const worked = await save(2, true);
    return {
      failed,
      between,
      worked,
      after: [await store.current(signal), await store.finished(signal)],
    };
  });
  const game = (step: number) => ({ id: 'a', step });
  expect(results).toEqual({
    failed: { ok: false, reason: 'failed' },
    between: [
      { ok: true, value: { game: game(1), savedBy: 'me' } },
      { ok: true, value: [] },
    ],
    worked: { ok: true, value: true },
    after: [
      { ok: true, value: { game: game(2), savedBy: 'me' } },
      { ok: true, value: [game(2)] },
    ],
  });
});

test('a game that was set aside changes places with the last one as a whole, or not at all', async ({
  page,
}) => {
  await load(page);
  const results = await page.evaluate(async () => {
    const store = session.indexedDbStore();
    const { signal } = new AbortController();
    const game = (id: string) => ({ id }) as SavedGame;
    const current = (id: string) => ({ game: game(id), savedBy: 'me' });
    await store.change(() => ({ current: current('b'), setAside: game('a') }), signal);
    await store.change(() => ({ current: current('c'), setAside: game('b') }), signal);
    const all = async () => [await store.setAside(signal), await store.current(signal)];
    const before = await all();
    const key = before[0]?.ok && Array.isArray(before[0].value) ? before[0].value[0].key : 0;
    const seen: unknown[] = [];
    const swap = () =>
      store.exchange(
        key,
        (last, aside) => {
          seen.push([last?.game, aside]);
          return aside ? { current: current('a'), setAside: last?.game } : null;
        },
        signal,
      );
    const { put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.put = function (...options) {
      const request = put.apply(this, options);
      // As a browser does when it finds while writing that there is no room.
      request.addEventListener('success', () => this.transaction.abort());
      return request;
    };
    const failed = await swap();
    IDBObjectStore.prototype.put = put;
    const between = await all();
    const worked = await swap();
    const after = await all();
    return { before, failed, between, worked, after, again: await swap(), seen, end: await all() };
  });
  const game = (id: string) => ({ id });
  const ok = (value: unknown) => ({ ok: true, value });
  const before = [
    ok([
      { key: 1, game: game('a') },
      { key: 2, game: game('b') },
    ]),
    ok({ game: game('c'), savedBy: 'me' }),
  ];
  const after = [
    ok([
      { key: 2, game: game('b') },
      // No key is used twice, also not after a write that failed.
      { key: expect.any(Number), game: game('c') },
    ]),
    ok({ game: game('a'), savedBy: 'me' }),
  ];
  expect(results).toEqual({
    before,
    failed: { ok: false, reason: 'failed' },
    between: before,
    worked: ok(true),
    after,
    again: ok(false),
    seen: [
      [game('c'), game('a')],
      [game('c'), game('a')],
      [game('a'), undefined],
    ],
    end: after,
  });
});

test('games from somewhere else are added once, and one that is refused does not stop the others', async ({
  page,
}) => {
  await load(page);
  const results = await page.evaluate(async () => {
    const store = session.indexedDbStore();
    const { signal } = new AbortController();
    const game = (id: unknown, step: number) => ({ id, step }) as SavedGame;
    const first = await store.addFinished([game('b', 1), game('a', 1)], signal);
    const again = await store.addFinished([game('a', 2), game('c', 2)], signal);
    // A browser takes no such key.
    const refused = await store.addFinished([game({}, 3), game('d', 3)], signal);
    return {
      answers: [first, again, refused],
      ids: await store.finishedIds(signal),
      some: await store.finishedOf(['d', 'gone', 'a'], signal),
    };
  });
  const ok = (value: unknown) => ({ ok: true, value });
  expect(results).toEqual({
    answers: [ok(true), ok(true), ok(false)],
    ids: ok(['a', 'b', 'c', 'd']),
    some: ok([
      { id: 'd', step: 3 },
      { id: 'a', step: 1 },
    ]),
  });
});

test('a full storage takes none of the games that come back', async ({ page }) => {
  await load(page);
  const results = await page.evaluate(async () => {
    const store = session.indexedDbStore();
    const { signal } = new AbortController();
    const { add } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.add = function (...options) {
      const request = add.apply(this, options);
      // As a browser does when it finds while writing that there is no room.
      request.addEventListener('success', () => this.transaction.abort());
      return request;
    };
    const full = await store.addFinished([{ id: 'a' }, { id: 'b' }], signal);
    IDBObjectStore.prototype.add = add;
    return [full, await store.finishedIds(signal), await store.addFinished([{ id: 'a' }], signal)];
  });
  expect(results).toEqual([
    { ok: false, reason: 'failed' },
    { ok: true, value: [] },
    { ok: true, value: true },
  ]);
});

test('a write that is asked to stop says truly if it was written', async ({ page }) => {
  await load(page);
  const results = await page.evaluate(async () => {
    const store = session.indexedDbStore();
    const { signal } = new AbortController();
    /** Stops at a moment, and gives the answer and what is stored after it. */
    const write = async (step: number, moment: 'before' | 'writing' | 'after') => {
      const controller = new AbortController();
      const stop = () => controller.abort();
      const current = { game: { id: 'a', step } as SavedGame, savedBy: 'me' };
      if (moment === 'before') stop();
      const { ok } = await store.change(() => {
        if (moment === 'writing') queueMicrotask(stop);
        return { current };
      }, controller.signal);
      stop();
      const now = await store.current(signal);
      return [moment, ok, now.ok && now.value?.game];
    };
    return [await write(1, 'after'), await write(2, 'before'), await write(3, 'writing')];
  });
  const kept = { id: 'a', step: 1 };
  expect(results).toEqual([
    ['after', true, kept],
    ['before', false, kept],
    ['writing', false, kept],
  ]);
});

test('the storage opens again after another tab changed or deleted it', async ({ page }) => {
  await load(page);
  await start(page);
  await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.deleteDatabase('games');
        request.onsuccess = resolve;
        request.onblocked = () => reject(new Error('The app holds on to its storage'));
      }),
  );
  const { dice, problem } = await roll(page);
  expect(problem).toBeNull();
  expect(await open(page)).toEqual({ status: 'ready', dice });
});

test('storage of a newer version is left alone', async ({ page }) => {
  await load(page);
  const names = () =>
    page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const request = indexedDB.open('games');
          request.onsuccess = () => {
            resolve([...request.result.objectStoreNames]);
            request.result.close();
          };
        }),
    );
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('games', 7);
        request.onupgradeneeded = () => request.result.createObjectStore('other');
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
      }),
  );
  expect(await open(page)).toEqual({ status: 'newer', dice: null });
  await expect(start(page)).rejects.toThrow('newer');
  expect(await names()).toEqual(['other']);
});

test('a browser without storage is a problem, not a crash', async ({ page }) => {
  await load(page);
  await page.evaluate(() => {
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new DOMException('Not allowed', 'SecurityError');
      },
    });
  });
  expect(await open(page)).toEqual({ status: 'no-storage', dice: null });
  await expect(start(page)).rejects.toThrow('no-storage');
});
