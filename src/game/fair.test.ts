import { expect, test } from 'vitest';
import { fairDie } from './index.ts';

test('every face has the same chance: of all 256 bytes each gets 42, and 4 are drawn again', () => {
  const bytes = Array.from({ length: 256 }, (_, byte) => byte);
  let drawn = 0;
  const rollDie = fairDie(() => bytes[drawn++ % 256] ?? 0);
  const counts: Record<number, number> = {};
  for (let roll = 0; roll < 252; roll++) {
    const die = rollDie();
    counts[die] = (counts[die] ?? 0) + 1;
  }
  expect(counts).toEqual({ 1: 42, 2: 42, 3: 42, 4: 42, 5: 42, 6: 42 });
  rollDie();
  expect(drawn).toBe(257);
});
