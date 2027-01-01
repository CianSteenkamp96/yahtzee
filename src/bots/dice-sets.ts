import type { Dice, Die } from '../game/index.ts';

/**
 * Five dice in any order are one set, such as "two 3s and three 6s". There are 252 of those. The 210
 * smaller sets are what a player can hold for the next roll, from four dice to none. Every set has a
 * number. The full ones come first, and a smaller set always has a higher number than a larger one.
 */

const FACES: readonly Die[] = [1, 2, 3, 4, 5, 6];

/** All ways to divide this many dice over the last so many numbers. */
function waysToDivide(dice: number, faces: number): number[][] {
  if (faces === 1) return [[dice]];
  const counts = Array.from({ length: dice + 1 }, (_, count) => count);
  return counts.flatMap((count) =>
    waysToDivide(dice - count, faces - 1).map((rest) => [count, ...rest]),
  );
}

/** For each set, how often it has each of the numbers 1 to 6. */
const SETS = [5, 4, 3, 2, 1, 0].flatMap((dice) => waysToDivide(dice, FACES.length));
const NUMBERS = new Map(SETS.map((counts, set) => [counts.join(), set]));
const numberOf = (counts: readonly number[]) => NUMBERS.get(counts.join());

/** The sets that one die more or less can give, for the numbers 1 to 6. Impossible ones are left out. */
const withOneDie = (set: number, change: 1 | -1) =>
  FACES.flatMap((_, face) => {
    const counts = SETS[set]?.map((count, index) => count + (index === face ? change : 0)) ?? [];
    return numberOf(counts) ?? [];
  });

export const ALL_SETS = SETS.length;
export const FULL_SETS = waysToDivide(5, FACES.length).length;

/** How many dice of this set show each of the numbers 1 to 6. */
export const countsOf = (set: number): readonly number[] => SETS[set] ?? [];

export const countDice = (dice: readonly Die[]): readonly number[] =>
  FACES.map((face) => dice.filter((die) => die === face).length);

export const setOf = (dice: readonly Die[]): number => numberOf(countDice(dice)) as number;

const DICE = SETS.slice(0, FULL_SETS).map((counts) =>
  FACES.flatMap((face) => Array<Die>(counts[face - 1] ?? 0).fill(face)),
);
/** The five dice of a full set, in order. */
export const diceOf = (set: number): Dice => DICE[set] as unknown as Dice;

/** Six sets for each smaller set, from the first smaller one on. */
const ONE_MORE = Int16Array.from(
  SETS.slice(FULL_SETS).flatMap((_, i) => withOneDie(FULL_SETS + i, 1)),
);
/** The sets with a die less, of all sets after each other. Those of a set end where the next ones start. */
const ONE_LESS = Int16Array.from(SETS.flatMap((_, set) => withOneDie(set, -1)));
const ONE_LESS_START = new Int16Array(ALL_SETS + 1);
SETS.forEach((_, set) => {
  ONE_LESS_START[set + 1] = (ONE_LESS_START[set] as number) + withOneDie(set, -1).length;
});

/** From a value for each full set: what every smaller set gives on average when the other dice are rolled. */
export function fillAverages(values: Float64Array): void {
  for (let set = FULL_SETS; set < ALL_SETS; set++) {
    const start = (set - FULL_SETS) * 6;
    let total = 0;
    for (let i = start; i < start + 6; i++) total += values[ONE_MORE[i] as number] as number;
    values[set] = total / 6;
  }
}

/** What to hold for one more roll, and what that gives on average, for each set of dice. */
export type Holds = {
  readonly averages: Float64Array;
  /** The value of the best hold that leaves at least one die to roll. */
  readonly best: Float64Array;
  /** The set of dice in that hold. */
  readonly hold: Int16Array;
};

export const newHolds = (): Holds => ({
  averages: new Float64Array(ALL_SETS),
  best: new Float64Array(ALL_SETS),
  hold: new Int16Array(ALL_SETS),
});

/** Finds the best hold for every set, given what each full set is worth after the roll. */
export function findHolds(afterRoll: Float64Array, { averages, best, hold }: Holds): void {
  averages.set(afterRoll);
  fillAverages(averages);
  // A hold is the whole smaller set, or the best hold of a set with one die less.
  for (let set = ALL_SETS - 1; set >= 0; set--) {
    let value = set < FULL_SETS ? Number.NEGATIVE_INFINITY : (averages[set] as number);
    let held = set;
    const end = ONE_LESS_START[set + 1] as number;
    for (let i = ONE_LESS_START[set] as number; i < end; i++) {
      const less = ONE_LESS[i] as number;
      if ((best[less] as number) > value) {
        value = best[less] as number;
        held = hold[less] as number;
      }
    }
    best[set] = value;
    hold[set] = held;
  }
}
