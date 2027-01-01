import { ROWS, UPPER_BONUS_FROM, UPPER_ROWS } from '../game/index.ts';
import type { Position } from './look-ahead.ts';

/**
 * How the table for hard is laid out. An outlook depends on the lower half with the saved rolls, and
 * on the upper half. It is the sum of `PRODUCTS` products of a number for the one and a number for the
 * other. That needs thousands of numbers, where a full table needs hundreds of thousands.
 */
export const PRODUCTS = 5;

/** The numbers of saved rolls in the table. 24 is the most that a player can have before another turn. */
export const SAVED_SAMPLES = [0, 2, 4, 8, 16, 24] as const;
/** First the option off, and then each number of saved rolls. */
export const COLUMNS = 1 + SAVED_SAMPLES.length;

const UPPER_BITS = 2 ** UPPER_ROWS.length - 1;
const LOWER_ROWS = ROWS.length - UPPER_ROWS.length;
const YAHTZEE_BIT = 1 << ROWS.indexOf('yahtzee');

/** The totals that the upper half can have when these rows are filled. */
function upperTotals(filled: number): number[] {
  let found = new Set([0]);
  UPPER_ROWS.forEach((_, i) => {
    if (!(filled & (1 << i))) return;
    const more = [...found].flatMap((total) => [0, 1, 2, 3, 4, 5].map((n) => total + n * (i + 1)));
    found = new Set(more.map((total) => Math.min(UPPER_BONUS_FROM, total)));
  });
  return [...found].sort((a, b) => a - b);
}

const upTo = (end: number) => Array.from({ length: end }, (_, i) => i);

/** Every upper half that exists. */
export const UPPER_HALVES = upTo(UPPER_BITS + 1).flatMap((filled) =>
  upperTotals(filled).map((upper) => ({ filled, upper })),
);
/** Every lower half that exists, as far as it matters for later points. */
export const LOWER_HALVES = [false, true].flatMap((extraCounts) =>
  upTo(2 ** LOWER_ROWS)
    .map((bits) => bits << UPPER_ROWS.length)
    .filter((filled) => !extraCounts || filled & YAHTZEE_BIT)
    .map((filled) => ({ filled, extraCounts })),
);

const upperKey = (filled: number, upper: number) => filled * (UPPER_BONUS_FROM + 1) + upper;
const lowerKey = (filled: number, extraCounts: boolean) => filled * 2 + Number(extraCounts);
const UPPER_PLACES = new Map(
  UPPER_HALVES.map(({ filled, upper }, place) => [upperKey(filled, upper), place]),
);
const LOWER_PLACES = new Map(
  LOWER_HALVES.map(({ filled, extraCounts }, place) => [lowerKey(filled, extraCounts), place]),
);

export const placesOf = ({ filled, extraCounts, upper }: Position) => ({
  lower: LOWER_PLACES.get(lowerKey(filled & ~UPPER_BITS, extraCounts)) as number,
  upper: UPPER_PLACES.get(upperKey(filled & UPPER_BITS, upper)) as number,
});

export const LOWER_NUMBERS = LOWER_HALVES.length * COLUMNS;
/** The numbers of one product: first those for the lower half, by column, and then for the upper half. */
export const NUMBERS = LOWER_NUMBERS + UPPER_HALVES.length;

/** Turns the text of the table back into whole numbers. `scripts/bot-table/pack.ts` does the opposite. */
export function unpack(text: string): Int16Array {
  const bytes = atob(text);
  const numbers = new Int16Array(bytes.length / 2);
  let last = 0;
  for (let i = 0; i < numbers.length; i++) {
    // All low bytes come first. Each number is the difference with the one before, without a sign.
    const code = bytes.charCodeAt(i) + 256 * bytes.charCodeAt(numbers.length + i);
    last += code % 2 === 0 ? code / 2 : -(code + 1) / 2;
    numbers[i] = last;
  }
  return numbers;
}
