import {
  COLUMNS,
  LOWER_HALVES,
  LOWER_NUMBERS,
  NUMBERS,
  PRODUCTS,
  SAVED_SAMPLES,
  UPPER_HALVES,
} from '../../src/bots/table-shape.ts';
import { ROWS } from '../../src/game/index.ts';
import type { Values } from './solve.ts';
import { worthIn } from './solve.ts';

/**
 * Finds the numbers in the table: products that together come as close as possible to all values. It
 * starts somewhere and then improves one side at a time, each time the best for the other side
 * ("alternating least squares").
 */

const ROUNDS = 25;
/** How much heavier the option off counts. It has one column, and saved rolls have six. */
const WEIGHT_WITHOUT_SAVED_ROLLS = 4;
/** Only few cards have one or two empty rows, but every game gets there. */
const WEIGHT_OF_LAST_ROUNDS = 4;
/** About how precise the table is, in points. */
const PRECISION = 0.3;

const addTo = (list: Float64Array, i: number, more: number) => {
  list[i] = (list[i] as number) + more;
};

type Side = { readonly count: number; readonly numbers: Float64Array };
const newSide = (count: number): Side => ({
  count,
  numbers: new Float64Array(count * PRODUCTS),
});

export type Table = { readonly numbers: Int16Array; readonly scales: readonly number[] };

export function squeeze(withoutSaved: Values, withSaved: Values): Table {
  const uppers = UPPER_HALVES.length;
  const wanted = new Float64Array(LOWER_NUMBERS * uppers);
  const weights = new Float64Array(LOWER_NUMBERS * uppers);
  for (let column = 0; column < COLUMNS; column++) {
    const saved = SAVED_SAMPLES[column - 1];
    const sampleBefore = SAVED_SAMPLES[column - 2] ?? 0;
    LOWER_HALVES.forEach((lower, i) => {
      UPPER_HALVES.forEach((upper, j) => {
        const filled = lower.filled | upper.filled;
        const rows = filled.toString(2).replaceAll('0', '').length;
        // The bots never ask for an empty or a full card, or for more saved rolls than a game gives.
        if (rows === 0 || rows === ROWS.length || (saved && sampleBefore >= 2 * rows)) return;
        const place = (column * LOWER_HALVES.length + i) * uppers + j;
        const position = { filled, yahtzee50: lower.yahtzee50, upper: upper.upper };
        wanted[place] = worthIn(
          saved === undefined ? withoutSaved : withSaved,
          position,
          saved ?? 0,
        );
        weights[place] =
          (saved === undefined ? WEIGHT_WITHOUT_SAVED_ROLLS : 1) *
          (rows >= ROWS.length - 2 ? WEIGHT_OF_LAST_ROUNDS : 1);
      });
    });
  }

  /** The best numbers for one side, given the other side. */
  const improve = (side: Side, other: Side, step: number, otherStep: number) => {
    const matrix = new Float64Array(PRODUCTS * PRODUCTS);
    const right = new Float64Array(PRODUCTS);
    for (let i = 0; i < side.count; i++) {
      matrix.fill(0);
      right.fill(0);
      for (let j = 0; j < other.count; j++) {
        const place = i * step + j * otherStep;
        const weight = weights[place] as number;
        if (weight === 0) continue;
        for (let p = 0; p < PRODUCTS; p++) {
          const factor = weight * (other.numbers[j * PRODUCTS + p] as number);
          addTo(right, p, factor * (wanted[place] as number));
          for (let q = 0; q <= p; q++) {
            addTo(matrix, p * PRODUCTS + q, factor * (other.numbers[j * PRODUCTS + q] as number));
          }
        }
      }
      for (let p = 0; p < PRODUCTS; p++) addTo(matrix, p * PRODUCTS + p, 1e-7);
      solveEquations(matrix, right);
      side.numbers.set(right, i * PRODUCTS);
    }
  };

  const lower = newSide(LOWER_NUMBERS);
  const upper = newSide(uppers);
  // Any start will do, if it is the same every time.
  let random = 1;
  upper.numbers.forEach((_, i) => {
    random = (random * 16807) % 2147483647;
    upper.numbers[i] = i % PRODUCTS === 0 ? 1 : random / 2147483647 - 0.5;
  });
  for (let round = 0; round < ROUNDS; round++) {
    improve(lower, upper, uppers, 1);
    improve(upper, lower, 1, uppers);
    separate(upper);
  }
  improve(lower, upper, uppers, 1);

  // Round the upper side, let the lower side make up for that, and then round that one too.
  const steps = products.map((p) => PRECISION / largest(lower, p));
  const roundTo = (side: Side, step: (product: number) => number) =>
    side.numbers.forEach((number, i) => {
      side.numbers[i] = Math.round(number / step(i % PRODUCTS)) * step(i % PRODUCTS);
    });
  roundTo(upper, (p) => steps[p] as number);
  improve(lower, upper, uppers, 1);

  const numbers = new Int16Array(NUMBERS * PRODUCTS);
  const put = (side: Side, start: number, step: (product: number) => number) =>
    side.numbers.forEach((number, i) => {
      const product = i % PRODUCTS;
      const whole = Math.round(number / step(product));
      if (Math.abs(whole) > 32767) throw new RangeError(`${whole} does not fit in the table`);
      numbers[product * NUMBERS + start + Math.floor(i / PRODUCTS)] = whole;
    });
  put(lower, 0, () => PRECISION);
  put(upper, LOWER_NUMBERS, (p) => steps[p] as number);
  return { numbers, scales: steps.map((step) => step * PRECISION) };
}

const products = Array.from({ length: PRODUCTS }, (_, p) => p);
const largest = ({ count, numbers }: Side, product: number) => {
  let most = 0;
  for (let i = 0; i < count; i++)
    most = Math.max(most, Math.abs(numbers[i * PRODUCTS + product] as number));
  return most;
};

/** Takes out of each product what the ones before it already say, and makes its largest number 1. */
function separate(side: Side): void {
  const { count, numbers } = side;
  const at = (i: number, p: number) => numbers[i * PRODUCTS + p] as number;
  for (const p of products) {
    for (let q = 0; q < p; q++) {
      let [shared, size] = [0, 0];
      for (let i = 0; i < count; i++) {
        shared += at(i, p) * at(i, q);
        size += at(i, q) ** 2;
      }
      for (let i = 0; i < count; i++)
        addTo(numbers, i * PRODUCTS + p, -((shared / size) * at(i, q)));
    }
    const most = largest(side, p);
    for (let i = 0; i < count; i++) numbers[i * PRODUCTS + p] = at(i, p) / most;
  }
}

/** Solves a small set of equations (Cholesky). The answer replaces `right`. */
function solveEquations(matrix: Float64Array, right: Float64Array): void {
  const n = right.length;
  const at = (i: number, j: number) => matrix[i * n + j] as number;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let rest = at(i, j);
      for (let k = 0; k < j; k++) rest -= at(i, k) * at(j, k);
      matrix[i * n + j] = i === j ? Math.sqrt(Math.max(rest, 1e-12)) : rest / at(j, j);
    }
  }
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < i; k++) addTo(right, i, -(at(i, k) * (right[k] as number)));
    right[i] = (right[i] as number) / at(i, i);
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) addTo(right, i, -(at(k, i) * (right[k] as number)));
    right[i] = (right[i] as number) / at(i, i);
  }
}
