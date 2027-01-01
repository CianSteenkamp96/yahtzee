import { availableParallelism } from 'node:os';
import { Worker, workerData } from 'node:worker_threads';
import { FULL_SETS, fillAverages, findHolds, newHolds } from '../../src/bots/dice-sets.ts';
import type { Outlook, Position } from '../../src/bots/look-ahead.ts';
import {
  bestStops,
  isWorthRolling,
  restAfter,
  resultsOf,
  stopsOf,
} from '../../src/bots/look-ahead.ts';
import { UPPER_HALVES } from '../../src/bots/table-shape.ts';
import type { Scorecard } from '../../src/game/index.ts';
import { REGULAR_ROLLS, ROWS, UPPER_BONUS_FROM, UPPER_ROWS } from '../../src/game/index.ts';

/**
 * Works out what every position is worth on average, for one person who plays alone. It starts with
 * the cards that have one empty row, and works back to the empty card.
 */

/** Room for 0 to 24 saved rolls. */
const SAVED = 25;
const CARDS = 2 ** ROWS.length;
const UPPERS = UPPER_BONUS_FROM + 1;
const UPPER_BITS = 2 ** UPPER_ROWS.length - 1;
const YAHTZEE_BIT = 1 << ROWS.indexOf('yahtzee');

export type Values = Float64Array;
const placeOf = ({ filled, extraCounts, upper }: Position) =>
  ((filled + (extraCounts ? CARDS : 0)) * UPPERS + upper) * SAVED;
/** What the rest of the game is worth in this position with this many saved rolls. */
export const worthIn = (values: Values, position: Position, saved: number): number =>
  values[placeOf(position) + saved] as number;

/** How many rows are filled. */
export const bitsIn = (number: number) => number.toString(2).replaceAll('0', '').length;

/** A card in this position. How its points are divided over the rows does not matter. */
function cardFor({ filled, extraCounts, upper }: Position): Scorecard {
  const firstUpper = UPPER_ROWS.findIndex((_, i) => filled & (1 << i));
  const points = ROWS.map((_, i) => {
    if (!(filled & (1 << i))) return null;
    if (i === firstUpper) return upper;
    return 1 << i === YAHTZEE_BIT && extraCounts ? 50 : 0;
  });
  return {
    rows: Object.fromEntries(ROWS.map((row, i) => [row, points[i]])),
    extraYahtzees: 0,
  } as Scorecard;
}

/**
 * Fills in the values for one card. Without an outlook it plays as well as possible. With one, it
 * chooses by that outlook, and the values are what those choices really give.
 */
function solveCard(
  values: Values,
  filled: number,
  extraCounts: boolean,
  withSavedRolls: boolean,
  outlook?: Outlook,
): void {
  // A turn adds at most two saved rolls.
  const mostSaved = withSavedRolls ? (REGULAR_ROLLS - 1) * bitsIn(filled) : 0;
  const mostAfter = withSavedRolls ? mostSaved + REGULAR_ROLLS - 1 : 0;
  const real: Outlook = (after) => values.subarray(placeOf(after), placeOf(after) + SAVED);
  const stops = stopsOf(cardFor({ filled, extraCounts, upper: 0 }));
  const stop = new Int32Array(FULL_SETS);
  const holds = newHolds();
  const realAverages = new Float64Array(holds.averages.length);

  type Value = { chosenBy: Float64Array; real: Float64Array };
  const newValue = (): Value => {
    const chosenBy = new Float64Array(FULL_SETS);
    return { chosenBy, real: outlook ? new Float64Array(FULL_SETS) : chosenBy };
  };
  const listOf = (length: number) => Array.from({ length }, newValue);
  const stopping = listOf(mostAfter + 1);
  const onlySaved = listOf(mostSaved + 1);
  const [oneLeft, twoLeft] = [newValue(), newValue()];

  /** From what the next roll is worth to what the dice are worth before it. */
  const before = (next: Value, now: Value, into: Value) => {
    findHolds(next.chosenBy, holds);
    if (outlook) {
      realAverages.set(next.real);
      fillAverages(realAverages);
    }
    for (let set = 0; set < FULL_SETS; set++) {
      const rolls = isWorthRolling(holds.best[set] as number, now.chosenBy[set] as number);
      if (outlook) {
        const hold = holds.hold[set] as number;
        into.real[set] = (rolls ? realAverages[hold] : now.real[set]) as number;
      }
      into.chosenBy[set] = (rolls ? holds.best[set] : now.chosenBy[set]) as number;
    }
  };

  for (const half of UPPER_HALVES) {
    if (half.filled !== (filled & UPPER_BITS)) continue;
    const position = { filled, extraCounts, upper: half.upper };
    const card = cardFor(position);
    const results = resultsOf(stops, card);
    const rest = restAfter(results, outlook ?? real, mostAfter);
    const realRest = outlook ? restAfter(results, real, mostAfter) : rest;
    stopping.forEach((value, saved) => {
      bestStops(stops, results, rest, saved, value.chosenBy, stop);
      if (!outlook) return;
      for (let set = 0; set < FULL_SETS; set++) {
        const at = stop[set] as number;
        value.real[set] = (results[at]?.points as number) + (realRest[at]?.[saved] as number);
      }
    });
    const place = placeOf(position);
    const stoppingWith = (saved: number) => stopping[withSavedRolls ? saved : 0] as Value;
    onlySaved.forEach((value, saved) => {
      const last = onlySaved[saved - 1];
      if (last) before(last, stoppingWith(saved), value);
      else {
        value.chosenBy.set(stoppingWith(0).chosenBy);
        value.real.set(stoppingWith(0).real);
      }
    });
    onlySaved.forEach((value, saved) => {
      before(value, stoppingWith(saved + 1), oneLeft);
      before(oneLeft, stoppingWith(saved + 2), twoLeft);
      realAverages.set(twoLeft.real);
      fillAverages(realAverages);
      // The last set is the one without dice, so this is the first roll.
      values[place + saved] = realAverages.at(-1) as number;
    });
    // No game gets here, but the table needs a straight line up to its next sample.
    for (let saved = mostSaved + 1; saved < SAVED && mostSaved > 0; saved++) {
      const at = place + saved;
      values[at] = 2 * (values[at - 1] as number) - (values[at - 2] as number);
    }
  }
}

/** An outlook that a worker can find by itself. */
export type OutlookModule = { readonly file: string; readonly name: string };
type Job = {
  readonly values: SharedArrayBuffer;
  /** The next card to take, counted over all workers. */
  readonly next: SharedArrayBuffer;
  readonly withSavedRolls: boolean;
  readonly outlook?: OutlookModule;
  /** How many filled rows the cards of this round have. */
  readonly rows: number;
};

/** The cards in order of work. Each only needs those with more filled rows. */
const ALL_CARDS = Array.from({ length: CARDS }, (_, filled) => filled)
  .filter((filled) => filled < CARDS - 1)
  .flatMap((filled) =>
    (filled & YAHTZEE_BIT ? [false, true] : [false]).map((extraCounts) => ({
      filled,
      extraCounts,
    })),
  );

/** Solves a whole game. With an outlook: what a player gets who decides by it. */
export async function solve(withSavedRolls: boolean, outlook?: OutlookModule): Promise<Values> {
  const values = new SharedArrayBuffer(8 * 2 * CARDS * UPPERS * SAVED);
  for (let rows = ROWS.length - 1; rows >= 0; rows--) {
    const next = new SharedArrayBuffer(4);
    const job: Job = { values, next, withSavedRolls, outlook, rows };
    const workers = Array.from(
      { length: Math.max(1, Math.floor(availableParallelism() / 2)) },
      () =>
        new Promise<void>((done, failed) => {
          new Worker(new URL(import.meta.url), { workerData: { botTable: job } })
            .on('error', failed)
            .on('exit', (code) => (code === 0 ? done() : failed(new Error(`Exit code ${code}`))));
        }),
    );
    await Promise.all(workers);
  }
  return new Float64Array(values);
}

async function work({ values, next, withSavedRolls, outlook, rows }: Job) {
  const given = outlook && (await import(outlook.file))[outlook.name](withSavedRolls);
  const cards = ALL_CARDS.filter(({ filled }) => bitsIn(filled) === rows);
  const counter = new Int32Array(next);
  for (;;) {
    const card = cards[Atomics.add(counter, 0, 1)];
    if (!card) return;
    solveCard(new Float64Array(values), card.filled, card.extraCounts, withSavedRolls, given);
  }
}

if (workerData?.botTable) await work(workerData.botTable);
