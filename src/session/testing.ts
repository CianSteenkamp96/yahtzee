import { chooseAction } from '../bots/index.ts';
import type { RollDie } from '../game/index.ts';
import { frozen, seededDie } from '../game/testing.ts';
import type { Games } from './games.ts';
import { gamesOn } from './games.ts';
import type { Clock } from './pace.ts';
import type { SavedGame, Seat, Setup } from './saved-game.ts';
import type { Listener, Session, Step, View } from './session.ts';
import type { Change, Current, Store, Stored } from './store.ts';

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
  readonly setAside: unknown[];
  /** How many changes are going on, and the most there ever were at once. */
  busy: number;
  busiest: number;
  /** How often something was to be written. */
  tries: number;
};

export function memoryStore(): MemoryStore {
  const store: MemoryStore = {
    does: 'works',
    release() {},
    game: null,
    ended: new Map(),
    setAside: [],
    busy: 0,
    busiest: 0,
    tries: 0,
    current: (signal: AbortSignal) => answer(signal, () => store.game),
    finished: (signal: AbortSignal) => answer(signal, () => [...store.ended.values()]),
    async change(decide: (current: Current | null) => Change | null, signal: AbortSignal) {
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
    },
  };

  function write({ current, finished, setAside }: Change) {
    store.game = copy(current);
    if (finished) store.ended.set(finished.id, copy(finished));
    if (setAside !== undefined) store.setAside.push(copy(setAside));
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

const copy = <T>(value: T): T => frozen(structuredClone(value));

let ids = 0;

/** An app on a device. Another one with the same store is another tab, or the app after a restart. */
export function app(options: { store?: MemoryStore; rollDie?: RollDie } = {}) {
  const { store = memoryStore(), rollDie = seededDie(1) } = options;
  const clock = clockByHand();
  const games = gamesOn({ store, clock, rollDie, newId: () => `id-${++ids}` });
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
