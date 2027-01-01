import type { Dice, Die, GameState, Player, RollDie, Row, Scorecard } from './index.ts';
import { play, ROWS, startGame } from './index.ts';

/** Made-up cards, dice and games for tests. */

export function cardWith(filled: Partial<Record<Row, number>>, extraYahtzees = 0): Scorecard {
  const rows = Object.fromEntries(ROWS.map((row) => [row, filled[row] ?? null]));
  return { rows: rows as Record<Row, number | null>, extraYahtzees };
}

/** A card with the least points in every row, except in those that are given. `null` leaves a row empty. */
export function fullCardExcept(given: Partial<Record<Row, number | null>>): Scorecard {
  const least = (row: Row) => (row === 'chance' ? 5 : 0);
  const rows = Object.fromEntries(ROWS.map((row) => [row, row in given ? given[row] : least(row)]));
  return { rows: rows as Record<Row, number | null>, extraYahtzees: 0 };
}

/** Dice that fall exactly like this, one after the other. Rolling more of them is an error. */
export function fallsAs(...faces: number[]): RollDie {
  const left = [...faces];
  return () => {
    const face = left.shift();
    if (face === undefined) throw new Error('More dice were rolled than the test expected');
    return face as ReturnType<RollDie>;
  };
}

export const noRoll: RollDie = fallsAs();

/** Does an action that must be allowed. */
export function done(state: GameState, ...rest: [Parameters<typeof play>[1], RollDie?]): GameState {
  const result = play(state, rest[0], rest[1] ?? noRoll);
  if (!result.ok) throw new Error(`Refused: ${result.reason}`);
  return result.state;
}

/** A game in which these players have these cards, and the first one just got these dice. */
export function gameAt(options: {
  players: Partial<Player>[];
  dice: Dice;
  rollsLeft?: number;
  withSavedRolls?: boolean;
}): GameState {
  const { players, dice, rollsLeft = 2, withSavedRolls = false } = options;
  const start = startGame({ players: players.length, withSavedRolls });
  return {
    ...start,
    players: start.players.map((player, seat) => ({ ...player, ...players[seat] })),
    turn: { seat: 0, rollsLeft, dice, held: [false, false, false, false, false] },
  };
}

/** Makes every later change to this value throw. */
export function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
}

/** The same numbers every time, so that a failure can be repeated. */
export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Dice for whole games. They fall the same way every time. */
export function seededDie(seed: number): RollDie {
  const random = seeded(seed);
  return () => (Math.floor(random() * 6) + 1) as Die;
}
