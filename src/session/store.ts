import type { SavedGame } from './saved-game.ts';

/** The one game that this device goes on with, as it came out of the storage. */
export type Current = {
  readonly game: unknown;
  /** The session that wrote it. */
  readonly savedBy: unknown;
};

/** A game that was set aside. The one that waits longest has the lowest key, and no key is used twice. */
export type Aside = { readonly key: number; readonly game: unknown };

/** What to write, all of it or nothing. */
export type Change = {
  readonly current: { readonly game: SavedGame; readonly savedBy: string };
  /** A game that ended with this change. */
  readonly finished?: SavedGame;
  /** A game that makes way for another one, and is not over as far as we know. */
  readonly setAside?: unknown;
};

/** `newer`: a later version of the app changed the storage. `failed`: nothing was written. */
export type Stored<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: 'failed' | 'newer' };

/**
 * Where games are kept. Nothing here throws. `signal` asks to stop, but the answer comes only when it
 * is sure if something was written.
 */
export type Store = {
  current(signal: AbortSignal): Promise<Stored<Current | null>>;
  finished(signal: AbortSignal): Promise<Stored<readonly unknown[]>>;
  /** Only the `id` of every finished game. */
  finishedIds(signal: AbortSignal): Promise<Stored<readonly string[]>>;
  finishedOf(ids: readonly string[], signal: AbortSignal): Promise<Stored<readonly unknown[]>>;
  /**
   * Adds finished games from somewhere else. One that is there stays as it is. The value is `false` if one was
   * refused. The others are added then.
   */
  addFinished(
    games: readonly { readonly id: string }[],
    signal: AbortSignal,
  ): Promise<Stored<boolean>>;
  /**
   * Looks at the current game and changes it, with nothing in between. `decide` gives `null` to change
   * nothing, and then the value is `false`.
   */
  change(
    decide: (current: Current | null) => Change | null,
    signal: AbortSignal,
  ): Promise<Stored<boolean>>;
  /** Every game that was set aside, the one that waits longest first. */
  setAside(signal: AbortSignal): Promise<Stored<readonly Aside[]>>;
  /**
   * As `change`, for the game that was set aside under `key`. With a change it leaves there. `decide` gets
   * `undefined` when it is gone.
   */
  exchange(
    key: number,
    decide: (current: Current | null, aside: unknown) => Change | null,
    signal: AbortSignal,
  ): Promise<Stored<boolean>>;
};

/** Not the name of the app, because that may change. See decision 0003. */
const DATABASE = 'games';
const CURRENT = 'current';
const FINISHED = 'finished';
const SET_ASIDE = 'set-aside';

/** Games in the IndexedDB of a browser or the Android app. See decision 0007. */
export function indexedDbStore(): Store {
  let connection: Promise<IDBDatabase> | null = null;

  function connect(): Promise<IDBDatabase> {
    if (connection) return connection;
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      // Without a version number, so that an older app can open what a newer one made.
      const request = indexedDB.open(DATABASE);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(CURRENT);
        request.result.createObjectStore(FINISHED, { keyPath: 'id' });
        request.result.createObjectStore(SET_ASIDE, { autoIncrement: true });
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        // Another tab wants to change or delete the database. The next use opens it again.
        database.onversionchange = () => database.close();
        if (connection !== opening) database.close();
        resolve(database);
      };
    });
    connection = opening;
    return opening;
  }

  /** Does `work` in one transaction. What it gives counts only when everything is written. */
  async function transact<T>(
    mode: IDBTransactionMode,
    signal: AbortSignal,
    work: (transaction: IDBTransaction, give: (value: T) => void) => void,
  ): Promise<Stored<T>> {
    // A second time, because a database that was closed has to be opened again.
    for (let attempt = 1; attempt <= 2 && !signal.aborted; attempt++) {
      try {
        const database = await Promise.race([connect(), stopped(signal)]);
        if (signal.aborted) break;
        const names = [CURRENT, FINISHED, SET_ASIDE];
        if (!names.every((name) => database.objectStoreNames.contains(name))) {
          return { ok: false, reason: 'newer' };
        }
        const transaction = database.transaction(names, mode, { durability: 'strict' });
        return await outcome(transaction, signal, work);
      } catch {
        connection = null;
      }
    }
    connection = null;
    return { ok: false, reason: 'failed' };
  }

  return {
    current: (signal) =>
      transact('readonly', signal, (transaction, give) => {
        readCurrent(transaction, give);
      }),
    finished: (signal) =>
      transact('readonly', signal, (transaction, give) => {
        const request = transaction.objectStore(FINISHED).getAll();
        request.onsuccess = () => give(request.result);
      }),
    finishedIds: (signal) =>
      transact('readonly', signal, (transaction, give) => {
        const request = transaction.objectStore(FINISHED).getAllKeys();
        request.onsuccess = () => give(request.result.map(String));
      }),
    finishedOf: (ids, signal) =>
      transact('readonly', signal, (transaction, give) => {
        const games: unknown[] = [];
        give(games);
        for (const id of ids) {
          const request = transaction.objectStore(FINISHED).get(id);
          request.onsuccess = () => void (request.result && games.push(request.result));
        }
      }),
    addFinished: (games, signal) =>
      transact('readwrite', signal, (transaction, give) => {
        give(true);
        for (const game of games) addOnce(transaction, game, () => give(false));
      }),
    change: (decide, signal) =>
      transact('readwrite', signal, (transaction, give) => {
        readCurrent(transaction, (current) => {
          const change = decide(current);
          if (change) write(transaction, change);
          give(change !== null);
        });
      }),
    setAside: (signal) =>
      transact('readonly', signal, (transaction, give) => {
        const store = transaction.objectStore(SET_ASIDE);
        const keys = store.getAllKeys();
        const games = store.getAll();
        // Requests are answered in order, and both go by key.
        games.onsuccess = () =>
          give(games.result.map((game, index) => ({ key: Number(keys.result[index]), game })));
      }),
    exchange: (key, decide, signal) =>
      transact('readwrite', signal, (transaction, give) => {
        const store = transaction.objectStore(SET_ASIDE);
        const aside = store.get(key);
        readCurrent(transaction, (current) => {
          const change = decide(current, aside.result);
          if (change) {
            store.delete(key);
            write(transaction, change);
          }
          give(change !== null);
        });
      }),
  };
}

const stopped = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });

/** Waits for the real end of a transaction, also after asking it to stop. */
function outcome<T>(
  transaction: IDBTransaction,
  signal: AbortSignal,
  work: (transaction: IDBTransaction, give: (value: T) => void) => void,
): Promise<Stored<T>> {
  return new Promise((resolve) => {
    let given: Stored<T> = { ok: false, reason: 'failed' };
    const stop = () => {
      try {
        transaction.abort();
      } catch {
        // It is already being written. `complete` or `abort` still comes.
      }
    };
    transaction.oncomplete = () => resolve(given);
    transaction.onabort = () => resolve({ ok: false, reason: 'failed' });
    signal.addEventListener('abort', stop, { once: true });
    work(transaction, (value) => {
      given = { ok: true, value };
    });
  });
}

function readCurrent(transaction: IDBTransaction, then: (current: Current | null) => void): void {
  const store = transaction.objectStore(CURRENT);
  const game = store.get('game');
  const savedBy = store.get('savedBy');
  // Requests are answered in order, so the first one is there too.
  savedBy.onsuccess = () =>
    then(game.result === undefined ? null : { game: game.result, savedBy: savedBy.result });
}

/** `add` never replaces. Without `preventDefault` one refused game would undo the whole transaction. */
function addOnce(transaction: IDBTransaction, game: unknown, onRefused: () => void): void {
  try {
    const request = transaction.objectStore(FINISHED).add(game);
    request.onerror = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (request.error?.name !== 'ConstraintError') onRefused();
    };
  } catch {
    onRefused();
  }
}

function write(transaction: IDBTransaction, { current, finished, setAside }: Change): void {
  if (setAside !== undefined) transaction.objectStore(SET_ASIDE).add(setAside);
  if (finished) transaction.objectStore(FINISHED).put(finished);
  transaction.objectStore(CURRENT).put(current.game, 'game');
  transaction.objectStore(CURRENT).put(current.savedBy, 'savedBy');
}
