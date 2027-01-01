import { expect, test } from 'vitest';
import { rollDie } from './dice.ts';

test('the dice of the app show every face as often', () => {
  const rolls = 600_000;
  const counts = new Map<number, number>();
  for (let roll = 0; roll < rolls; roll++) {
    const die = rollDie();
    counts.set(die, (counts.get(die) ?? 0) + 1);
  }
  expect([...counts.keys()].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  const expected = rolls / 6;
  const chiSquare = [...counts.values()].reduce(
    (sum, count) => sum + (count - expected) ** 2 / expected,
    0,
  );
  // With 5 degrees of freedom, fair dice get above 50 about once in a billion runs.
  expect(chiSquare).toBeLessThan(50);
});
