import { chooseAction } from '../bots/index.ts';
import type { RollDie } from '../game/index.ts';
import { frozen, seededDie } from '../game/testing.ts';
import type { Games } from './games.ts';
import { gamesOn } from './games.ts';
import type { Clock } from './pace.ts';
import type { SavedGame, Seat, Setup } from './saved-game.ts';
import type { GameCopy } from './second-copy.ts';
import type { Listener, Session, Step, View } from './session.ts';
import type { Aside, Change, Current, Store, Stored } from './store.ts';

/** A device for tests: time, storage and dice do what the test says. */

export const ann: Seat = { kind: 'person', name: 'Ann' };
export const ben: Seat = { kind: 'person', name: 'Ben' };
export const bot: Seat = { kind: 'bot', name: 'Robin', level: 'easy' };

export const setup = (seats: readonly Seat[], withSavedRolls = false): Setup => ({
  seats,
  you: seats.findIndex(({ kind }) => kind === 'person'),
  withSavedRolls,
});

/** Everything that waits only for other code, and not for time, is done after this. */
const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

export function clockByHand() {
  let time = Date.UTC(2027, 0, 1);
  let setBy = 0;
  let timers: { at: number; then: () => void }[] = [];
  return {
    now: () => time + setBy,
    after(ms: number, then: () => void) {
      const timer = { at: time + ms, then };
      timers.push(timer);
      return () => {
        timers = timers.filter((other) => other !== timer);
      };
    },
    /** Lets time go by, and everything happen that is due. */
    async pass(ms: number) {
      const end = time + ms;
      await settled();
      for (;;) {
        const [next] = timers.filter(({ at }) => at <= end).sort((a, b) => a.at - b.at);
        if (!next) break;
        timers = timers.filter((timer) => timer !== next);
        time = Math.max(time, next.at);
        next.then();
        await settled();
      }
      time = end;
    },
    /** Someone changes the clock of the device. */
    setBy(ms: number) {
      setBy += ms;
    },
  } satisfies Clock & Record<string, unknown>;
}

/**
 * - `fails`: reads and writes nothing, and says so.
 * - `full`: reads, but writes nothing.
 * - `hangs`: writes nothing, and answers only when it is asked to stop.
 * - `late`: writes only after it is asked to stop.
 * - `stuck`: writes only when the test calls `release`, whatever it is asked.
 * - `lies`: writes, but says that it did not.
 */
type Behaviour = 'works' | 'fails' | 'full' | 'hangs' | 'late' | 'stuck' | 'lies';

type MemoryStore = Store & {
  does: Behaviour;
  release(): void;
  game: Current | null;
  readonly ended: Map<string, SavedGame>;
  /** The games that were set aside, by key. */
  readonly aside: Map<number, unknown>;
  /** How many changes are going on, and the most there ever were at once. */
  busy: number;
  busiest: number;
  /** How often something was to be written. */
  tries: number;
  /** How often something was asked for a second copy. */
  askedForCopy: number;
  /** A game with this `id` is never added. */
  refuses: string | null;
};

export function memoryStore(): MemoryStore {
  /** A key is never used again, as in a browser. */
  let lastKey = 0;
  const store: MemoryStore = {
    does: 'works',
    release() {},
    game: null,
    ended: new Map(),
    aside: new Map(),
    busy: 0,
    busiest: 0,
    tries: 0,
    askedForCopy: 0,
    refuses: null,
    current: (signal: AbortSignal) => answer(signal, () => store.game),
    finished: (signal: AbortSignal) => answer(signal, () => [...store.ended.values()]),
    finishedIds(signal: AbortSignal) {
      store.askedForCopy++;
      return answer(signal, () => [...store.ended.keys()]);
    },
    finishedOf(ids: readonly string[], signal: AbortSignal) {
      store.askedForCopy++;
      return answer(signal, () => ids.flatMap((id) => store.ended.get(id) ?? []));
    },
    async addFinished(games: readonly { readonly id: string }[], signal: AbortSignal) {
      store.askedForCopy++;
      if (store.does === 'full') return { ok: false, reason: 'failed' };
      return answer(signal, () => {
        for (const game of games) {
          if (game.id === store.refuses || store.ended.has(game.id)) continue;
          store.ended.set(game.id, copy(game as SavedGame));
        }
        return !games.some(({ id }) => id === store.refuses);
      });
    },
    setAside: (signal: AbortSignal) =>
      answer(signal, () => [...store.aside].map(([key, game]): Aside => ({ key, game }))),
    exchange: (
      key: number,
      decide: (current: Current | null, aside: unknown) => Change | null,
      signal: AbortSignal,
    ) =>
      changeWith((current) => {
        const change = decide(current, store.aside.get(key));
        if (change) store.aside.delete(key);
        return change;
      }, signal),
    change: (decide: (current: Current | null) => Change | null, signal: AbortSignal) =>
      changeWith(decide, signal),
  };

  async function changeWith(
    decide: (current: Current | null) => Change | null,
    signal: AbortSignal,
  ): Promise<Stored<boolean>> {
    store.tries++;
    store.busy++;
    store.busiest = Math.max(store.busiest, store.busy);
    const isFull = store.does === 'full';
    const result = await answer<boolean>(signal, () => {
      const change = isFull ? null : decide(store.game);
      if (change) write(change);
      return change !== null;
    });
    store.busy--;
    return isFull ? { ok: false, reason: 'failed' } : result;
  }

  function write({ current, finished, setAside }: Change) {
    store.game = copy(current);
    if (finished) store.ended.set(finished.id, copy(finished));
    if (setAside !== undefined) store.aside.set(++lastKey, copy(setAside));
  }

  async function answer<T>(signal: AbortSignal, work: () => T): Promise<Stored<T>> {
    const { does } = store;
    await Promise.resolve();
    if (does === 'hangs' || does === 'late') {
      await new Promise((resolve) => signal.addEventListener('abort', resolve));
    }
    if (does === 'stuck') {
      await new Promise<void>((resolve) => {
        store.release = resolve;
      });
    }
    if (does === 'fails' || does === 'hangs') return { ok: false, reason: 'failed' };
    const value = work();
    return does === 'lies' ? { ok: false, reason: 'failed' } : { ok: true, value };
  }

  return store;
}

/** The game that is saved now. */
export const savedIn = (store: MemoryStore) => store.game?.game as SavedGame;

/** The games that are set aside now, the one that waits longest first. */
export const asideIn = (store: MemoryStore) => [...store.aside.values()];

const copy = <T>(value: T): T => frozen(structuredClone(value));

let ids = 0;

/**
 * The files of the Android app.
 * - `fails`: says no to every question, as an Android side that does not know them.
 * - `hangs`: answers only when the test calls `release`.
 */
type MemoryCopy = GameCopy & {
  does: 'works' | 'fails' | 'hangs';
  release(): void;
  /** `null` for a file that cannot be read. */
  readonly files: Map<string, string | null>;
  /** A file with this name can never be written. */
  refuses: string | null;
  /** How many it reads at once. */
  most: number;
  /** What was asked, in order. */
  readonly asked: string[];
};

export function memoryCopy(): MemoryCopy {
  const files: MemoryCopy['files'] = new Map();
  const answer = async <T>(what: string, work: () => T): Promise<T> => {
    here.asked.push(what);
    if (here.does === 'fails') throw new Error('Not known');
    if (here.does === 'hangs') {
      await new Promise<void>((resolve) => {
        here.release = resolve;
      });
    }
    return work();
  };
  const here: MemoryCopy = {
    does: 'works',
    release() {},
    files,
    refuses: null,
    most: 1000,
    asked: [],
    names: () => answer('names', () => [...files.keys()]),
    read: (names) =>
      answer('read', () => names.slice(0, here.most).map((name) => files.get(name) ?? null)),
    add: (games) =>
      answer('add', () => {
        for (const { name, text } of games) {
          if (name !== here.refuses && !files.has(name)) files.set(name, text);
        }
        return games.map(({ name }) => name).filter((name) => name === here.refuses);
      }),
  };
  return here;
}

/** An app on a device. Another one with the same store is another tab, or the app after a restart. */
export function app(
  options: { store?: MemoryStore; rollDie?: RollDie; gameCopy?: GameCopy | null } = {},
) {
  const { store = memoryStore(), rollDie = seededDie(1), gameCopy = null } = options;
  const clock = clockByHand();
  const games = gamesOn({ store, clock, rollDie, newId: () => `id-${++ids}`, gameCopy });
  return { store, clock, games };
}

export async function started(games: Games, to: Setup, replaces: string | null = null) {
  const result = await games.start(to, replaces);
  if (!result.ok) throw new Error(`Not started: ${result.reason}`);
  return result.session;
}

export async function opened(games: Games): Promise<Session> {
  const result = await games.open();
  if (result.status !== 'ready') throw new Error(`Not opened: ${result.status}`);
  return result.session;
}

/** Writes down everything that a screen gets. */
export function watch(session: Session) {
  const steps: Step[] = [];
  const views: View[] = [];
  const listener: Listener = (view, step) => {
    views.push(view);
    if (step) steps.push(step);
  };
  return { steps, views, stop: session.subscribe(listener) };
}

/** Plays on until `until`, or to the end. People decide like an easy bot. */
export async function playOn(
  session: Session,
  clock: ReturnType<typeof clockByHand>,
  until: () => boolean = () => false,
): Promise<void> {
  // Bots play only when someone watches.
  session.subscribe(() => {});
  for (let i = 0; session.view.state.turn && !until(); i++) {
    if (i > 20_000) throw new Error('The game does not go on');
    if (session.view.canAct) session.act(chooseAction('easy', session.view.state));
    await clock.pass(100);
  }
}

/** The last score of a game alone waits for someone to choose it. */
export async function beforeTheLastScore(session: Session, clock: ReturnType<typeof clockByHand>) {
  const isLast = () => {
    const { state, canAct } = session.view;
    const empty = state.players.flatMap(({ card }) =>
      Object.values(card.rows).filter((points) => points === null),
    );
    return canAct && empty.length === 1 && chooseAction('easy', state).type === 'score';
  };
  await playOn(session, clock, isLast);
  return chooseAction('easy', session.view.state);
}
