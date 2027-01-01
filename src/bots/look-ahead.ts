import type { Action, GameState, Row, Scorecard } from '../game/index.ts';
import {
  choices,
  EXTRA_YAHTZEE_POINTS,
  ROWS,
  totals,
  UPPER_BONUS,
  UPPER_BONUS_FROM,
  UPPER_ROWS,
} from '../game/index.ts';
import { countsOf, diceOf, FULL_SETS, findHolds, newHolds, setOf } from './dice-sets.ts';
import { holdOrRoll } from './hold.ts';

/** All of a card that matters for the points that can still come. */
export type Position = {
  /** A bit for each filled row, in the order of `ROWS`. */
  readonly filled: number;
  /** If the Yahtzee row holds 50, so that extra Yahtzees count. */
  readonly yahtzee50: boolean;
  /** The points in the upper half, at most `UPPER_BONUS_FROM`. */
  readonly upper: number;
};

/**
 * The points that the rest of the game gives on average, for each number of saved rolls from 0 to
 * `mostSaved`, which is 0 without that option. It is never asked about a full card, because nothing comes after that.
 */
export type Outlook = (after: Position, mostSaved: number) => ArrayLike<number>;

const FULL_CARD = 2 ** ROWS.length - 1;
/** Differences below this come from rounding. Then stopping wins. */
const ROUNDING = 1e-9;

export function positionOf(card: Scorecard): Position {
  const filled = ROWS.reduce((bits, row, i) => bits | (card.rows[row] === null ? 0 : 1 << i), 0);
  const upper = Math.min(UPPER_BONUS_FROM, totals(card).upper);
  return { filled, yahtzee50: card.rows.yahtzee === 50, upper };
}

/** Everything that stopping can lead to with this card. It is the same for every upper total. */
export type Stops = {
  /** The stops of a full set of dice run from `start[set]` to `start[set + 1]`. */
  readonly start: readonly number[];
  /** The points for each stop, with those for an extra Yahtzee. */
  readonly points: readonly number[];
  /** The place in `results` for each stop. */
  readonly result: readonly number[];
  readonly results: readonly { readonly row: Row; readonly points: number }[];
};

/** A bot decides a few times in a turn, each time with the same card. */
const known = new WeakMap<Scorecard, Stops>();

export function stopsOf(card: Scorecard): Stops {
  const stops = known.get(card) ?? findStops(card);
  known.set(card, stops);
  return stops;
}

function findStops(card: Scorecard): Stops {
  const start = [0];
  const points: number[] = [];
  const result: number[] = [];
  const results: { row: Row; points: number }[] = [];
  const places = new Map<string, number>();
  for (let set = 0; set < FULL_SETS; set++) {
    for (const choice of choices(card, diceOf(set))) {
      const key = `${choice.row} ${choice.points}`;
      const place = places.get(key) ?? results.length;
      if (place === results.length) results.push({ row: choice.row, points: choice.points });
      places.set(key, place);
      result.push(place);
      points.push(choice.points + (choice.extraYahtzee ? EXTRA_YAHTZEE_POINTS : 0));
    }
    start.push(points.length);
  }
  return { start, points, result, results };
}

function positionAfter(before: Position, row: Row, points: number): Position {
  const upper = UPPER_ROWS.includes(row) ? before.upper + points : before.upper;
  return {
    filled: before.filled | (1 << ROWS.indexOf(row)),
    yahtzee50: before.yahtzee50 || (row === 'yahtzee' && points === 50),
    upper: Math.min(UPPER_BONUS_FROM, upper),
  };
}

/** What each way to stop adds besides its points: the upper bonus, and the rest of the game. */
export function afterStops(
  stops: Stops,
  before: Position,
  outlook: Outlook,
  mostSaved: number,
): { readonly bonus: number; readonly rest: ArrayLike<number> }[] {
  return stops.results.map(({ row, points }) => {
    const after = positionAfter(before, row, points);
    const reached = before.upper < UPPER_BONUS_FROM && after.upper === UPPER_BONUS_FROM;
    const isOver = after.filled === FULL_CARD;
    return {
      bonus: reached ? UPPER_BONUS : 0,
      rest: isOver ? new Float64Array(mostSaved + 1) : outlook(after, mostSaved),
    };
  });
}

/** The best way to stop, for each full set of dice, with this many saved rolls afterwards. */
export function bestStops(
  stops: Stops,
  after: ReturnType<typeof afterStops>,
  saved: number,
  value: Float64Array,
  stop: Int32Array,
): void {
  const add = after.map(({ bonus, rest }) => bonus + (rest[saved] as number));
  for (let set = 0; set < FULL_SETS; set++) {
    let best = Number.NEGATIVE_INFINITY;
    const end = stops.start[set + 1] as number;
    for (let i = stops.start[set] as number; i < end; i++) {
      const total = (stops.points[i] as number) + (add[stops.result[i] as number] as number);
      if (total > best) {
        best = total;
        stop[set] = i;
      }
    }
    value[set] = best;
  }
}

export const isWorthRolling = (roll: number, stop: number): boolean => roll > stop + ROUNDING;

/**
 * The best action after a roll. It weighs all rolls that can still come in this turn, regular and
 * saved, and adds the outlook for the rest of the game.
 */
export function lookAhead(state: GameState, outlook: Outlook): Action {
  const { turn, withSavedRolls } = state;
  const player = turn && state.players[turn.seat];
  if (!turn?.dice || !player) throw new RangeError('There are no dice to look at');

  // Regular rolls go first. So who stops with some rolls left has exactly those afterwards.
  const rolls = turn.rollsLeft + player.savedRolls;
  const savedAfter = (left: number) => (withSavedRolls ? left : 0);
  const stops = stopsOf(player.card);
  const after = afterStops(stops, positionOf(player.card), outlook, savedAfter(rolls));

  const own = setOf(turn.dice);
  const value = new Float64Array(FULL_SETS);
  const stop = new Int32Array(FULL_SETS);
  const holds = newHolds();
  holds.best.fill(Number.NEGATIVE_INFINITY);
  // From the last possible roll back to now.
  const next = new Float64Array(FULL_SETS);
  for (let left = 0; left <= rolls; left++) {
    if (left > 0) findHolds(next, holds);
    bestStops(stops, after, savedAfter(left), value, stop);
    for (let set = 0; set < FULL_SETS; set++) {
      const roll = holds.best[set] as number;
      const now = value[set] as number;
      next[set] = isWorthRolling(roll, now) ? roll : now;
    }
  }
  if (isWorthRolling(holds.best[own] as number, value[own] as number)) {
    return holdOrRoll(turn, countsOf(holds.hold[own] as number));
  }
  const { row } = stops.results[stops.result[stop[own] as number] as number] as { row: Row };
  return { type: 'score', row };
}
