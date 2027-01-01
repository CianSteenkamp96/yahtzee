import { describe, expect, test } from 'vitest';
import type { Dice } from '../game/index.ts';
import { ALL_SETS, countsOf, diceOf, FULL_SETS, findHolds, newHolds, setOf } from './dice-sets.ts';

const fullSets = Array.from({ length: FULL_SETS }, (_, set) => set);
/** What each roll is worth when only a Yahtzee counts. */
const yahtzeeOnly = Float64Array.from(fullSets, (set) => (countsOf(set).includes(5) ? 1 : 0));

describe('sets of dice', () => {
  test('there are 252 rolls and 210 ways to hold', () => {
    expect([FULL_SETS, ALL_SETS]).toEqual([252, 462]);
  });

  test('the order of the dice does not matter', () => {
    expect(setOf([5, 1, 3, 3, 1])).toBe(setOf([1, 1, 3, 3, 5]));
    expect(fullSets.map((set) => setOf(diceOf(set)))).toEqual(fullSets);
  });
});

describe('the best hold for one more roll', () => {
  test.each<[Dice, number, number[]]>([
    [[4, 4, 4, 4, 1], 1 / 6, [0, 0, 0, 4, 0, 0]],
    [[2, 4, 4, 4, 1], 1 / 36, [0, 0, 0, 3, 0, 0]],
    [[1, 1, 2, 3, 4], 1 / 216, [2, 0, 0, 0, 0, 0]],
  ])('for a Yahtzee from %j', (dice, chance, held) => {
    const holds = newHolds();
    findHolds(yahtzeeOnly, holds);
    expect(holds.best[setOf(dice)]).toBeCloseTo(chance, 12);
    expect(countsOf(holds.hold[setOf(dice)] as number)).toEqual(held);
  });

  test('it always leaves a die to roll', () => {
    const holds = newHolds();
    findHolds(yahtzeeOnly, holds);
    expect(holds.best[setOf([6, 6, 6, 6, 6])]).toBeCloseTo(1 / 6, 12);
  });

  test('a Yahtzee within three rolls has the known chance of 4.6029%', () => {
    const holds = newHolds();
    let value = yahtzeeOnly;
    for (let roll = 0; roll < 2; roll++) {
      findHolds(value, holds);
      value = value.map((now, set) => Math.max(now, holds.best[set] as number));
    }
    findHolds(value, holds);
    expect(holds.averages.at(-1)).toBeCloseTo(0.046028643, 8);
  });
});
