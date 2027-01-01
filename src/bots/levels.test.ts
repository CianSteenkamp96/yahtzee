import { expect, test } from 'vitest';
import { averageOf } from './testing.ts';

/**
 * The averages that decision 0006 gives, measured by playing. The dice are the same every time, so
 * this cannot fail by chance. Saved rolls have a file of their own, so that both run at the same time.
 */
test('hard beats medium, and medium beats easy', { timeout: 60_000 }, () => {
  const easy = averageOf('easy', { games: 4000, withSavedRolls: false });
  const medium = averageOf('medium', { games: 400, withSavedRolls: false });
  const hard = averageOf('hard', { games: 400, withSavedRolls: false });
  expect(hard - medium).toBeGreaterThan(15);
  expect(medium - easy).toBeGreaterThan(15);
  // Exact: 254.2 and 227.0. Easy must not become stronger either.
  expect(hard).toBeGreaterThan(248);
  expect(medium).toBeGreaterThan(221);
  expect(easy).toBeGreaterThan(175);
  expect(easy).toBeLessThan(184);
});
