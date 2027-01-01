import type { RollDie } from '../game/index.ts';
import type { Clock } from './pace.ts';
import { inTime, withPatience } from './pace.ts';
import type { SavedGame, Setup } from './saved-game.ts';
import { isSetup, newGame, readSavedGame } from './saved-game.ts';
import type { OwnSession, Session } from './session.ts';
import { startSession } from './session.ts';
import type { Change, Current, Store, Stored } from './store.ts';

export type OpenResult =
  | { readonly status: 'ready'; readonly session: Session }
  /** `broken` and `newer`: there is a game that this app cannot read. It is still there. */
  | { readonly status: 'none' | 'broken' | 'newer' | 'no-storage' };

export type StartResult =
  | { readonly ok: true; readonly session: Session }
  /**
   * `game-on`: another game is not finished, and `replaces` does not say that it may go. Or it cannot be
   * read, and `open` did not tell that yet.
   * `newer`: a later version of the app changed the storage.
   */
  | { readonly ok: false; readonly reason: 'game-on' | 'invalid' | 'newer' | 'no-storage' };

export type FinishedResult =
  | {
      readonly ok: true;
      readonly games: readonly SavedGame[];
      /** How many more there are that this app cannot read. They are kept. */
      readonly unreadable: number;
    }
  | { readonly ok: false; readonly reason: 'newer' | 'no-storage' };

/** The games on this device. There is one to go on with, and every finished one is kept. */
export type Games = {
  /** Goes on with the saved game, also to show the end of one. Closes the session that there was. */
  open(): Promise<OpenResult>;
  /**
   * Starts a game and closes the session that there was. `replaces` is the `id` of an unfinished game
   * that the player agreed to lose, or `null`.
   */
  start(setup: Setup, replaces: string | null): Promise<StartResult>;
  /** Every finished game once, in no special order. */
  finished(): Promise<FinishedResult>;
  /** Saves what is not saved yet. `false` if that does not work now, and then closing the app would lose it. */
  settled(): Promise<boolean>;
};

export type Device = {
  readonly store: Store;
  readonly clock: Clock;
  readonly rollDie: RollDie;
  /** Gives something that no other game or session has, on any device. */
  newId(): string;
};

export function gamesOn(device: Device): Games {
  const { store, clock, newId } = device;
  /** Stays until all its steps are saved, also after the end or `close`. */
  let session: OwnSession | null = null;
  /** If `open` told that the saved game cannot be read. Only then another one may take its place. */
  let toldUnreadable = false;
  let last: Promise<unknown> = Promise.resolve();

  /** One after the other, also when someone taps twice. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = last.then(work);
    last = result.catch(() => {});
    return result;
  }

  /** Saves what the last session did. It goes on trying when this gives up. */
  const settled = async () => !session || inTime(clock, session.settle(), false);

  const ask = <T>(work: (signal: AbortSignal) => Promise<Stored<T>>): Promise<Stored<T>> =>
    inTime(clock, withPatience(clock, work), FAILED);

  async function open(): Promise<OpenResult> {
    // It does nothing while we read, and plays on if that fails.
    session?.freeze(true);
    const result = (await settled()) ? await ask((signal) => store.current(signal)) : FAILED;
    if (!result.ok) {
      session?.freeze(false);
      return { status: reasonOf(result) };
    }
    session?.close();
    if (!result.value) return { status: 'none' };
    const read = readSavedGame(result.value.game);
    toldUnreadable = !read.ok;
    if (!read.ok) return { status: read.reason };
    session = startSession(read.game, { ...device, token: newId() });
    return { status: 'ready', session };
  }

  async function start(setup: Setup, replaces: string | null): Promise<StartResult> {
    if (!isSetup(setup)) return { ok: false, reason: 'invalid' };
    if (!(await settled())) return { ok: false, reason: 'no-storage' };
    const game = newGame(setup, newId(), clock.now());
    const token = newId();
    const result = await ask((signal) =>
      store.change((current) => {
        const change = changeToNew(game, token, current, replaces);
        return change?.setAside === undefined || toldUnreadable ? change : null;
      }, signal),
    );
    if (!result.ok) return { ok: false, reason: reasonOf(result) };
    if (!result.value) return { ok: false, reason: 'game-on' };
    session?.close();
    session = startSession(game, { ...device, token });
    return { ok: true, session };
  }

  async function finished(): Promise<FinishedResult> {
    const result = await ask((signal) => store.finished(signal));
    if (!result.ok) return { ok: false, reason: reasonOf(result) };
    const games = result.value
      .map(readSavedGame)
      // Without an end it would count as lost.
      .flatMap((read) => (read.ok && read.game.finishedAt !== null ? read.game : []));
    return { ok: true, games, unreadable: result.value.length - games.length };
  }

  return {
    open: () => inTurn(open),
    start: (setup, replaces) => inTurn(() => start(setup, replaces)),
    finished,
    settled: () => inTurn(settled),
  };
}

const FAILED = { ok: false, reason: 'failed' } as const;

const reasonOf = ({ reason }: { reason: 'failed' | 'newer' }) =>
  reason === 'newer' ? 'newer' : 'no-storage';

/** `null` if that would end a game that someone still wants to play. */
function changeToNew(
  game: SavedGame,
  token: string,
  current: Current | null,
  replaces: string | null,
): Change | null {
  const change = { current: { game, savedBy: token } };
  if (!current) return change;
  const read = readSavedGame(current.game);
  if (!read.ok) return { ...change, setAside: current.game };
  return read.game.finishedAt !== null || read.game.id === replaces ? change : null;
}
