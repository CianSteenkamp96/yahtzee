/**
 * Keeps the whole app on the device, so it works without a connection. See decision 0013.
 *
 * `scripts/offline.ts` makes `sw.js` from this file, and puts `VERSION` and `FILES` above it. It runs apart
 * from the app, so it imports nothing.
 */

/** Goes up with any change, and so does this file. That is how a browser sees that there is a new version. */
declare const VERSION: string;
/** Every file of the app, with its hash. A file with another hash is never stored. */
declare const FILES: Readonly<Record<string, string>>;

/** What a worker has besides a page. The compiler knows only pages. */
type Later = Event & { waitUntil(work: Promise<unknown>): void };
type Asked = Later & { readonly request: Request; respondWith(answer: Promise<Response>): void };
type Told = Later & { readonly data: unknown; readonly ports: readonly MessagePort[] };
type Scope = {
  addEventListener(type: 'install' | 'activate', then: (event: Later) => void): void;
  addEventListener(type: 'fetch', then: (event: Asked) => void): void;
  addEventListener(type: 'message', then: (event: Told) => void): void;
  skipWaiting(): Promise<void>;
  readonly registration: { readonly installing: unknown; readonly waiting: unknown };
  readonly clients: {
    claim(): Promise<void>;
    matchAll(options: { type: 'window'; includeUncontrolled: boolean }): Promise<unknown[]>;
  };
};
const scope = self as unknown as Scope;

/** Other stores of this address are not ours to remove. */
const PREFIX = 'app-';
const STORE = PREFIX + VERSION;
const PATHS = Object.keys(FILES);

/** Stores what is missing. Fails if not everything is there in the end. */
async function fill(): Promise<void> {
  const store = await caches.open(STORE);
  const added: string[] = [];
  const results = await Promise.allSettled(
    PATHS.map(async (path) => {
      if (await store.match(path)) return;
      const answer = await fetch(path, { integrity: FILES[path] ?? '', cache: 'no-cache' });
      if (!answer.ok) throw new Error(`${path} gives ${answer.status}`);
      await store.put(path, answer);
      added.push(path);
    }),
  );
  const problems = results.flatMap((result) => (result.status === 'rejected' ? result.reason : []));
  if (problems.length === 0) return;
  if (problems.some(({ name }) => name === 'QuotaExceededError')) {
    // The games need the room more. What was there before can be in use.
    await Promise.all(added.map((path) => store.delete(path)));
    if ((await store.keys()).length === 0) await caches.delete(STORE);
  }
  throw problems[0];
}

/** Removes older versions. Not while there is a newer one, because this cannot tell them apart. */
async function takeOver(): Promise<void> {
  const { installing, waiting } = scope.registration;
  if (!installing && !waiting) {
    const old = (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== STORE);
    await Promise.all(old.map((name) => caches.delete(name)));
  }
  await scope.clients.claim();
}

/** Whatever is wrong with the store, the network can still have the file. */
async function answer(path: string, request: Request): Promise<Response> {
  try {
    const stored = await (await caches.open(STORE)).match(path);
    if (stored) return stored;
  } catch {}
  return fetch(request);
}

async function isComplete(): Promise<boolean> {
  try {
    const store = await caches.open(STORE);
    return (await Promise.all(PATHS.map((path) => store.match(path)))).every(Boolean);
  } catch {
    return false;
  }
}

/** With two tabs one can be in the middle of a game, and it would lose the files of its version. */
async function takeOverIfAlone(): Promise<void> {
  const pages = await scope.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (pages.length < 2) await scope.skipWaiting();
}

scope.addEventListener('install', (event) => event.waitUntil(fill()));
scope.addEventListener('activate', (event) => event.waitUntil(takeOver()));
scope.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  // Everything that is not a file of the app goes its own way, such as the rooms of step 2.
  if (request.method !== 'GET' || origin !== location.origin || !(pathname in FILES)) return;
  event.respondWith(answer(pathname, request));
  // A browser may have thrown something away.
  if (request.mode === 'navigate') event.waitUntil(fill().catch(() => {}));
});
scope.addEventListener('message', (event) => {
  if (event.data === 'use') event.waitUntil(takeOverIfAlone());
  if (event.data === 'complete') {
    event.waitUntil(isComplete().then((isAll) => event.ports[0]?.postMessage(isAll)));
  }
});
