import type { BotLevel } from '../bots/index.ts';
import { BOT_LEVELS } from '../bots/index.ts';
import type { Action, GameState, ReadResult, Row } from '../game/index.ts';
import { MAX_PLAYERS, ROWS, readGame, startGame } from '../game/index.ts';

export type Seat =
  | { readonly kind: 'person'; readonly name: string }
  | { readonly kind: 'bot'; readonly name: string; readonly level: BotLevel };

/** What is chosen before a game. */
export type Setup = {
  /** In the order of play, with at least one person. */
  readonly seats: readonly Seat[];
  /** The seat of the person whose statistics this device keeps, or nobody. */
  readonly you: number | null;
  readonly withSavedRolls: boolean;
};

export type SavedTurn = {
  /** Five characters for each roll: what a die shows, or `-` if it was held. So `--3-6` threw two dice. */
  readonly rolls: readonly string[];
  /** `null` only in the turn that is going on. */
  readonly row: Row | null;
};

/** A game as it is kept on the device, while it is on and when it is finished. See decision 0007. */
export type SavedGame = {
  readonly version: 1;
  readonly id: string;
  /** Goes up with every action, so it tells which of two copies is newer. */
  readonly step: number;
  /** Milliseconds since 1970, like `finishedAt`. */
  readonly startedAt: number;
  /** `null` while the game is on. */
  readonly finishedAt: number | null;
  /** Without the time that the app was closed or nobody did anything. */
  readonly playedMs: number;
  readonly seats: readonly Seat[];
  readonly you: number | null;
  readonly state: GameState;
  /** In the order of play, so every seat has one in each round. The first roll makes a new one. */
  readonly turns: readonly SavedTurn[];
};

export type ReadSavedGame =
  | { readonly ok: true; readonly game: SavedGame }
  | { readonly ok: false; readonly reason: 'broken' | 'newer' };

const HELD = '-';
/** A longer silence between two actions does not count as playing. */
const LONGEST_GAP = 5 * 60_000;

/** Of anything, because the setup of the next game also comes out of a storage. */
export const isSetup = (data: unknown): data is Setup =>
  isObject(data) &&
  areSeats(data.seats) &&
  data.seats.some(({ kind }) => kind === 'person') &&
  isYou(data.you, data.seats) &&
  typeof data.withSavedRolls === 'boolean';

export function newGame(setup: Setup, id: string, now: number): SavedGame {
  const { seats, you, withSavedRolls } = setup;
  return {
    version: 1,
    id,
    step: 0,
    startedAt: now,
    finishedAt: null,
    playedMs: 0,
    seats: seats.map((seat) =>
      seat.kind === 'bot'
        ? { kind: 'bot', name: seat.name, level: seat.level }
        : { kind: 'person', name: seat.name },
    ),
    you,
    state: startGame({ players: seats.length, withSavedRolls }),
    turns: [],
  };
}

/** The game after an action that the rules allowed. `since` is when the previous one was. */
export function withAction(
  game: SavedGame,
  action: Action,
  state: GameState,
  time: { since: number; now: number },
): SavedGame {
  return {
    ...game,
    step: game.step + 1,
    finishedAt: state.turn ? null : time.now,
    playedMs: game.playedMs + Math.min(Math.max(time.now - time.since, 0), LONGEST_GAP),
    state,
    turns: turnsAfter(game, action, state),
  };
}

function turnsAfter(game: SavedGame, action: Action, state: GameState): readonly SavedTurn[] {
  const { turn } = game.state;
  if (!turn || action.type === 'hold') return game.turns;
  const going = (turn.dice && game.turns.at(-1)) || { rolls: [], row: null };
  const before = turn.dice ? game.turns.slice(0, -1) : game.turns;
  if (action.type === 'score') return [...before, { ...going, row: action.row }];
  const dice = state.turn?.dice ?? [];
  const roll = dice.map((die, place) => (turn.held[place] ? HELD : die)).join('');
  return [...before, { ...going, rolls: [...going.rolls, roll] }];
}

/**
 * Checks what came out of the storage. Never throws and repairs nothing. A game that is on must be
 * possible under the rules, because it is played on. Of a finished game only the structure counts, so that
 * a later change of a rule cannot make it unreadable.
 */
export function readSavedGame(data: unknown): ReadSavedGame {
  if (!isObject(data)) return { ok: false, reason: 'broken' };
  if (Number.isInteger(data.version) && Number(data.version) > 1) {
    return { ok: false, reason: 'newer' };
  }
  const state = data.finishedAt === null ? readGame(data.state) : readEnd(data.state);
  if (!state.ok) return state;
  return isSavedGame(data, state.state)
    ? { ok: true, game: data }
    : { ok: false, reason: 'broken' };
}

/** The state of a finished game, without asking if the rules of today could lead to it. */
function readEnd(data: unknown): ReadResult {
  if (!isObject(data)) return { ok: false, reason: 'broken' };
  const { version, withSavedRolls, players, turn } = data;
  if (Number.isInteger(version) && Number(version) > 1) return { ok: false, reason: 'newer' };
  const isEnd =
    version === 1 &&
    typeof withSavedRolls === 'boolean' &&
    turn === null &&
    Array.isArray(players) &&
    Array.from(players).every(hasFullCard);
  return isEnd ? { ok: true, state: data as GameState } : { ok: false, reason: 'broken' };
}

function hasFullCard(player: unknown): boolean {
  if (!isObject(player) || !isCount(player.savedRolls) || !isObject(player.card)) return false;
  const { rows, extraYahtzees } = player.card;
  return isObject(rows) && ROWS.every((row) => isCount(rows[row])) && isCount(extraYahtzees);
}

type Unchecked<T> = { readonly [Key in keyof T]?: unknown };

const isObject = (data: unknown): data is Record<string, unknown> =>
  typeof data === 'object' && data !== null;

const isCount = (data: unknown): data is number => Number.isInteger(data) && Number(data) >= 0;

const isFromZero = (data: unknown): data is number => Number.isFinite(data) && Number(data) >= 0;

function isSavedGame(data: Unchecked<SavedGame>, state: GameState): data is SavedGame {
  const { version, id, step, startedAt, finishedAt, playedMs, seats, you, turns } = data;
  return (
    version === 1 &&
    typeof id === 'string' &&
    id !== '' &&
    isCount(step) &&
    isFromZero(startedAt) &&
    (state.turn ? finishedAt === null : isFromZero(finishedAt)) &&
    isFromZero(playedMs) &&
    areSeats(seats) &&
    seats.length === state.players.length &&
    isYou(you, seats) &&
    areTurns(turns, state)
  );
}

const areSeats = (data: unknown): data is readonly Seat[] =>
  Array.isArray(data) &&
  data.length >= 1 &&
  data.length <= MAX_PLAYERS &&
  Array.from(data).every(isSeat);

function isSeat(data: unknown): data is Seat {
  if (!isObject(data) || typeof data.name !== 'string') return false;
  return (
    data.kind === 'person' || (data.kind === 'bot' && BOT_LEVELS.some((l) => l === data.level))
  );
}

const isYou = (data: unknown, seats: readonly Seat[]): data is number | null =>
  data === null || (Number.isInteger(data) && seats[Number(data)]?.kind === 'person');

/** If these turns filled exactly the rows that are filled, and ended with the dice on the table. */
function areTurns(data: unknown, { players, turn }: GameState): data is readonly SavedTurn[] {
  if (!Array.isArray(data) || !Array.from(data).every(isTurn)) return false;
  const turns: readonly SavedTurn[] = data;
  const ended = turn?.dice ? turns.slice(0, -1) : turns;
  const going = turn?.dice ? turns.at(-1) : null;
  if (going === undefined || (going && going.row !== null)) return false;
  if (going && lastDice(going) !== turn?.dice?.join('')) return false;
  return players.every(({ card }, seat) => {
    const chosen = ended
      .filter((_, index) => index % players.length === seat)
      .map(({ row }) => row);
    const filled = ROWS.filter((row) => card.rows[row] !== null);
    return chosen.length === filled.length && filled.every((row) => chosen.includes(row));
  });
}

function isTurn(data: unknown): data is SavedTurn {
  if (!isObject(data) || !Array.isArray(data.rolls)) return false;
  const [first, ...others] = Array.from<unknown>(data.rolls);
  const isRoll = (roll: unknown) =>
    typeof roll === 'string' && /^[1-6-]{5}$/.test(roll) && /[1-6]/.test(roll);
  return (
    isRoll(first) &&
    !String(first).includes(HELD) &&
    others.every(isRoll) &&
    (data.row === null || typeof data.row === 'string')
  );
}

/** What was on the table after the last roll of a turn. */
function lastDice({ rolls }: SavedTurn): string {
  return rolls.reduce((dice, roll) =>
    Array.from(roll, (die, place) => (die === HELD ? dice[place] : die)).join(''),
  );
}
