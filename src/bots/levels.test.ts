import { expect, test } from 'vitest';
import { average, pointsOf } from './testing.ts';

/**
 * The averages that decision 0006 gives, measured by playing. The dice are the same every time, so
 * this cannot fail by chance. Saved rolls have a file of their own, so that both run at the same time.
 */
test('hard beats medium, and medium beats easy', { timeout: 180_000 }, () => {
  const easy = average(pointsOf('easy', { games: 400, withSavedRolls: false }));
  const medium = average(pointsOf('medium', { games: 400, withSavedRolls: false }));
  const hard = average(pointsOf('hard', { games: 400, withSavedRolls: false }));
  expect(hard - medium).toBeGreaterThan(15);
  expect(medium - easy).toBeGreaterThan(18);
  // Exact: 254.2 and 227.2. Easy must not become stronger either.
  expect(hard).toBeGreaterThan(248);
  expect(medium).toBeGreaterThan(221);
  expect(easy).toBeGreaterThan(196);
  expect(easy).toBeLessThan(208);
});
