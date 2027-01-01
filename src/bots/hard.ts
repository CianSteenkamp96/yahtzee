import type { Action, GameState } from '../game/index.ts';
import type { Outlook } from './look-ahead.ts';
import { lookAhead } from './look-ahead.ts';
import { PACKED, SCALES } from './table.ts';
import {
  COLUMNS,
  LOWER_NUMBERS,
  NUMBERS,
  PRODUCTS,
  placesOf,
  SAVED_SAMPLES,
  unpack,
} from './table-shape.ts';

/** Knows the odds and plans for the whole game. It aims for the most points, not for the best chance to win. */
export const hard = (state: GameState): Action =>
  lookAhead(state, hardOutlook(state.withSavedRolls));

/** Read only when a hard bot plays, and then kept. */
let numbers: Int16Array | undefined;

export function hardOutlook(withSavedRolls: boolean): Outlook {
  numbers ??= unpack(PACKED);
  const table = numbers;
  return (after, mostSaved) => {
    const { lower, upper } = placesOf(after);
    const inColumn = (column: number) => {
      let total = 0;
      for (let product = 0; product < PRODUCTS; product++) {
        const start = product * NUMBERS;
        const forLower = table[start + column * (LOWER_NUMBERS / COLUMNS) + lower] as number;
        const forUpper = table[start + LOWER_NUMBERS + upper] as number;
        total += forLower * forUpper * (SCALES[product] as number);
      }
      return total;
    };
    if (!withSavedRolls) return [inColumn(0)];
    return betweenSamples(
      SAVED_SAMPLES.map((_, i) => inColumn(i + 1)),
      mostSaved,
    );
  };
}

/** The values for 0 to `mostSaved` saved rolls, on straight lines through the samples. */
function betweenSamples(samples: readonly number[], mostSaved: number): number[] {
  const values: number[] = [];
  let i = 0;
  for (let saved = 0; saved <= mostSaved; saved++) {
    // Above the last sample, the last line goes on.
    while (i < SAVED_SAMPLES.length - 2 && saved > (SAVED_SAMPLES[i + 1] as number)) i++;
    const from = SAVED_SAMPLES[i] as number;
    const to = SAVED_SAMPLES[i + 1] as number;
    const [low, high] = [samples[i] as number, samples[i + 1] as number];
    const value = low + ((high - low) * (saved - from)) / (to - from);
    // The table is not exact, but more saved rolls are never worth less.
    values.push(Math.max(value, values.at(-1) ?? value));
  }
  return values;
}
