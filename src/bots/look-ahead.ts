import type { Action, Dice, GameState, Row, Scorecard } from '../game/index.ts';
import {
  canHaveExtraYahtzee,
  choices,
  ROWS,
  scoreRow,
  totals,
  UPPER_BONUS_FROM,
} from '../game/index.ts';
import { countsOf, diceOf, FULL_SETS, findHolds, newHolds, setOf } from './dice-sets.ts';
import { holdOrRoll } from './hold.ts';

/** All of a card that matters for the points that can still come. */
export type Position = {
  /** A bit for each filled row, in the order of `ROWS`. */
  readonly filled: number;
  /** If extra Yahtzees give points. */
  readonly extraCounts: boolean;
  /** The points in the upper half, at most `UPPER_BONUS_FROM`. */
  readonly upper: number;
};

/**
 * The points that the rest of the game gives on average, for each number of saved rolls from 0 to
 * `mostSaved`, which is 0 without that option. It is never asked about a full card, because nothing
 * comes after that.
 */
export type Outlook = (after: Position, mostSaved: number) => ArrayLike<number>;

const FULL_CARD = 2 ** ROWS.length - 1;
/** Differences below this come from rounding. Then stopping wins. */
const ROUNDING = 1e-9;

export function positionOf(card: Scorecard): Position {
  const filled = ROWS.reduce((bits, row, i) => bits | (card.rows[row] === null ? 0 : 1 << i), 0);
  const upper = Math.min(UPPER_BONUS_FROM, totals(card).upper);
  return { filled, extraCounts: canHaveExtraYahtzee(card), upper };
}

/** Every way to stop with a card. They are the same for all cards with the same rows filled. */
export type Stops = {
  /** The stops of a full set of dice run from `start[set]` to `start[set + 1]`. */
  readonly start: readonly number[];
  /** The place in `different` for each stop. */
  readonly place: readonly number[];
  /** The stops with different results, each with an example of the dice. */
  readonly different: readonly { readonly row: Row; readonly dice: Dice }[];
};

export function stopsOf(card: Scorecard): Stops {
  const start = [0];
  const place: number[] = [];
  const different: { row: Row; dice: Dice }[] = [];
  const places = new Map<string, number>();
  for (let set = 0; set < FULL_SETS; set++) {
    const dice = diceOf(set);
    for (const { row, points, extraYahtzee } of choices(card, dice)) {
      const key = `${row} ${points} ${extraYahtzee}`;
      const at = places.get(key) ?? different.length;
      if (at === different.length) different.push({ row, dice });
      places.set(key, at);
      place.push(at);
    }
    start.push(place.length);
  }
  return { start, place, different };
}

/** What a stop adds to the total of this card, and the position after it. */
export type Result = { readonly points: number; readonly after: Position };

/** The results of the different stops, in the same order. The rules work them out. */
export function resultsOf({ different }: Stops, card: Scorecard): readonly Result[] {
  const before = totals(card).total;
  return different.map(({ row, dice }) => {
    const next = scoreRow(card, dice, row);
    return { points: totals(next).total - before, after: positionOf(next) };
  });
}

/** What the rest of the game gives after each result, for each number of saved rolls. */
export const restAfter = (
  results: readonly Result[],
  outlook: Outlook,
  mostSaved: number,
): readonly ArrayLike<number>[] =>
  results.map(({ after }) =>
    after.filled === FULL_CARD ? new Float64Array(mostSaved + 1) : outlook(after, mostSaved),
  );

/** The best way to stop, for each full set of dice, with this many saved rolls afterwards. */
export function bestStops(
  { start, place }: Stops,
  results: readonly Result[],
  rest: readonly ArrayLike<number>[],
  saved: number,
  value: Float64Array,
  stop: Int32Array,
): void {
  const worth = results.map(({ points }, at) => points + (rest[at]?.[saved] as number));
  for (let set = 0; set < FULL_SETS; set++) {
    let best = Number.NEGATIVE_INFINITY;
    const end = start[set + 1] as number;
    for (let i = start[set] as number; i < end; i++) {
      const at = place[i] as number;
      if ((worth[at] as number) > best) {
        best = worth[at] as number;
        stop[set] = at;
      }
    }
    value[set] = best;
  }
}

export const isWorthRolling = (roll: number, stop: number): boolean => roll > stop + ROUNDING;

/** A bot decides a few times in a turn, each time with the same card. */
const known = new WeakMap<Scorecard, { stops: Stops; results: readonly Result[] }>();

function lookAt(card: Scorecard) {
  const before = known.get(card);
  if (before) return before;
  const stops = stopsOf(card);
  const now = { stops, results: resultsOf(stops, card) };
  known.set(card, now);
  return now;
}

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
  const { stops, results } = lookAt(player.card);
  const rest = restAfter(results, outlook, savedAfter(rolls));

  const own = setOf(turn.dice);
  const value = new Float64Array(FULL_SETS);
  const stop = new Int32Array(FULL_SETS);
  const holds = newHolds();
  holds.best.fill(Number.NEGATIVE_INFINITY);
  // From the last possible roll back to now.
  const next = new Float64Array(FULL_SETS);
  for (let left = 0; left <= rolls; left++) {
    if (left > 0) findHolds(next, holds);
    bestStops(stops, results, rest, savedAfter(left), value, stop);
    for (let set = 0; set < FULL_SETS; set++) {
      const roll = holds.best[set] as number;
      const now = value[set] as number;
      next[set] = isWorthRolling(roll, now) ? roll : now;
    }
  }
  if (isWorthRolling(holds.best[own] as number, value[own] as number)) {
    return holdOrRoll(turn, countsOf(holds.hold[own] as number));
  }
  const { row } = stops.different[stop[own] as number] as { row: Row };
  return { type: 'score', row };
}
