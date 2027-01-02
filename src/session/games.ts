import type { RollDie } from '../game/index.ts';
import type { Clock } from './pace.ts';
import { askStore, inTime } from './pace.ts';
import type { SavedGame, Setup } from './saved-game.ts';
import { isSetup, newGame, readSavedGame } from './saved-game.ts';
import type { GameCopy } from './second-copy.ts';
import { keepSecondCopy } from './second-copy.ts';
import type { OwnSession, Session } from './session.ts';
import { startSession } from './session.ts';
import type { Aside, Change, Current, Store } from './store.ts';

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

/** A game that was set aside and can be played on. `key` is for `goOnWith`. */
export type Offer = { readonly key: number; readonly game: SavedGame };

export type GoOnResult =
  | { readonly ok: true }
  /**
   * `changed`: that game is no longer there, or there is a last game that cannot be read and `open` did not tell
   * that yet. Nothing was changed.
   * `newer`: a later version of the app changed the storage.
   */
  | { readonly ok: false; readonly reason: 'changed' | 'newer' | 'no-storage' };

/** The games on this device. There is one to go on with, and every finished one is kept. */
export type Games = {
  /** Goes on with the saved game, also to show the end of one. Closes the session that there was. */
  open(): Promise<OpenResult>;
  /**
   * Starts a game and closes the session that there was. `replaces` is the `id` of an unfinished game
   * that the player agreed to lose, or `null`.
   */
  start(setup: Setup, replaces: string | null): Promise<StartResult>;
  /**
   * The game that waits longest of those that were set aside and can be played on, or `null`. Also `null` when the
   * storage does not work, because `open` says that.
   */
  setAside(): Promise<Offer | null>;
  /**
   * Makes a game that was set aside the one to go on with. Call `open` after it. Nothing ends: a game that is on is
   * set aside in its place.
   */
  goOnWith(key: number): Promise<GoOnResult>;
  /** Every finished game once, in no special order. */
  finished(): Promise<FinishedResult>;
  /** Saves what is not saved yet. `false` if that does not work now, and then closing the app would lose it. */
  settled(): Promise<boolean>;
  /**
   * Brings back finished games that the storage lost, and copies those that are not in the second copy. Call it when the
   * page is there. Does nothing when that was done already, or without a second copy.
   */
  bringTogether(): void;
};

export type Device = {
  readonly store: Store;
  readonly clock: Clock;
  readonly rollDie: RollDie;
  /** Only in the Android app. */
  readonly gameCopy?: GameCopy | null;
  /** Gives something that no other game or session has, on any device. */
  newId(): string;
};

export function gamesOn(device: Device): Games {
  const { store, clock, newId, gameCopy } = device;
  const secondCopy = gameCopy ? keepSecondCopy(gameCopy, store, clock) : null;
  const onFinished = () => secondCopy?.again();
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

  async function open(): Promise<OpenResult> {
    // It does nothing while we read, and plays on if that fails.
    session?.freeze(true);
    const result = (await settled())
      ? await askStore(clock, (signal) => store.current(signal))
      : FAILED;
    if (!result.ok) {
      session?.freeze(false);
      return { status: reasonOf(result) };
    }
    session?.close();
    if (!result.value) return { status: 'none' };
    const read = readSavedGame(result.value.game);
    toldUnreadable = !read.ok;
    if (!read.ok) return { status: read.reason };
    session = startSession(read.game, { ...device, token: newId(), onFinished });
    return { status: 'ready', session };
  }

  async function start(setup: Setup, replaces: string | null): Promise<StartResult> {
    if (!isSetup(setup)) return { ok: false, reason: 'invalid' };
    if (!(await settled())) return { ok: false, reason: 'no-storage' };
    const game = newGame(setup, newId(), clock.now());
    const token = newId();
    const result = await askStore(clock, (signal) =>
      store.change((current) => {
        const change = changeToNew(game, token, current, replaces);
        return change?.setAside === undefined || toldUnreadable ? change : null;
      }, signal),
    );
    if (!result.ok) return { ok: false, reason: reasonOf(result) };
    if (!result.value) return { ok: false, reason: 'game-on' };
    session?.close();
    session = startSession(game, { ...device, token, onFinished });
    return { ok: true, session };
  }

  async function setAside(): Promise<Offer | null> {
    const result = await askStore(clock, (signal) => store.setAside(signal));
    return (result.ok && result.value.map(offerOf).find((offer) => offer !== null)) || null;
  }

  async function goOnWith(key: number): Promise<GoOnResult> {
    // A roll that came now would be lost for the game that makes way.
    session?.freeze(true);
    const result = (await settled())
      ? await askStore(clock, (signal) =>
          store.exchange(
            key,
            (current, game) => {
              const offer = offerOf({ key, game });
              return offer && changeBack(offer.game, newId(), current, toldUnreadable);
            },
            signal,
          ),
        )
      : FAILED;
    if (result.ok && result.value) return { ok: true };
    session?.freeze(false);
    return { ok: false, reason: result.ok ? 'changed' : reasonOf(result) };
  }

  async function finished(): Promise<FinishedResult> {
    // Otherwise the statistics could miss games that are on their way back.
    if (secondCopy) await inTime(clock, secondCopy.returned(), undefined, LONGEST_RETURN);
    const result = await askStore(clock, (signal) => store.finished(signal));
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
    setAside,
    goOnWith: (key) => inTurn(() => goOnWith(key)),
    finished,
    settled: () => inTurn(settled),
    bringTogether: () => void secondCopy?.returned(),
  };
}

/** Thousands of games take some seconds. After this, the statistics show what is there. */
const LONGEST_RETURN = 30_000;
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

/** `null` for a game that cannot be played on. It stays where it is. */
function offerOf({ key, game }: Aside): Offer | null {
  const read = readSavedGame(game);
  return read.ok && read.game.finishedAt === null ? { key, game: read.game } : null;
}

/** `null` if the last game cannot be read, and nobody was told. */
function changeBack(
  game: SavedGame,
  token: string,
  current: Current | null,
  toldUnreadable: boolean,
): Change | null {
  const change = { current: { game, savedBy: token } };
  if (!current) return change;
  const read = readSavedGame(current.game);
  if (read.ok && read.game.finishedAt !== null) return change;
  return read.ok || toldUnreadable ? { ...change, setAside: current.game } : null;
}
