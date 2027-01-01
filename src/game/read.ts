import type { Scorecard } from './card.ts';
import { filledRows } from './card.ts';
import type { GameState, Player, Turn } from './game.ts';
import { isDie, isHeld, MAX_PLAYERS, REGULAR_ROLLS } from './game.ts';
import { isPossible, ROWS } from './rows.ts';

export type ReadResult =
  | { readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly reason: 'broken' | 'newer' };

/**
 * Checks a saved game after `JSON.parse`, so that a game it accepts can be played to its end. Not
 * every impossible card is noticed, such as more extra Yahtzees than the other rows allow. It repairs
 * nothing.
 */
export function readGame(data: unknown): ReadResult {
  if (!isObject(data)) return { ok: false, reason: 'broken' };
  if (Number.isInteger(data.version) && Number(data.version) > 1) {
    return { ok: false, reason: 'newer' };
  }
  return isGame(data) ? { ok: true, state: data } : { ok: false, reason: 'broken' };
}

type Unchecked<T> = { readonly [Key in keyof T]?: unknown };

const isObject = (data: unknown): data is Record<string, unknown> =>
  typeof data === 'object' && data !== null;

const isCount = (data: unknown, highest: number): data is number =>
  Number.isInteger(data) && Number(data) >= 0 && Number(data) <= highest;

function isGame(data: Unchecked<GameState>): data is GameState {
  const { version, withSavedRolls, players, turn } = data;
  if (version !== 1 || typeof withSavedRolls !== 'boolean') return false;
  if (!Array.isArray(players) || players.length < 1 || players.length > MAX_PLAYERS) return false;
  if (!players.every((player) => isPlayer(player, withSavedRolls))) return false;

  const filled = players.map((player) => filledRows(player.card));
  if (turn === null) return filled.every((rows) => rows === ROWS.length);
  if (!isTurn(turn, players.length)) return false;
  // Everyone before this seat has had one turn more than this player and everyone after.
  const own = filled[turn.seat] ?? 0;
  return (
    own < ROWS.length && filled.every((rows, seat) => rows === (seat < turn.seat ? own + 1 : own))
  );
}

function isPlayer(data: unknown, withSavedRolls: boolean): data is Player {
  if (!isObject(data) || !isCard(data.card)) return false;
  // The first roll of a turn is always used, so a turn adds at most two.
  const most = withSavedRolls ? (REGULAR_ROLLS - 1) * filledRows(data.card) : 0;
  return isCount(data.savedRolls, most);
}

function isCard(data: unknown): data is Scorecard {
  if (!isObject(data) || !isObject(data.rows)) return false;
  const { rows, extraYahtzees } = data;
  const possible = ROWS.every((row) => {
    const points = rows[row];
    return points === null || (typeof points === 'number' && isPossible(row, points));
  });
  if (!possible) return false;
  // Every extra Yahtzee fills a row of its own, after the Yahtzee row.
  const most = rows.yahtzee === 50 ? filledRows(data as Scorecard) - 1 : 0;
  return isCount(extraYahtzees, most);
}

function isTurn(data: unknown, players: number): data is Turn {
  if (!isObject(data)) return false;
  const { seat, rollsLeft, dice, held } = data;
  if (!isCount(seat, players - 1) || !isCount(rollsLeft, REGULAR_ROLLS) || !isHeld(held)) {
    return false;
  }
  if (rollsLeft === REGULAR_ROLLS) return dice === null && !held.includes(true);
  return Array.isArray(dice) && dice.length === 5 && dice.every(isDie);
}
