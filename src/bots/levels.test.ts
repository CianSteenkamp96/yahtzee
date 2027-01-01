import { expect, test } from 'vitest';
import { average, pointsOf } from './testing.ts';

/**
 * The averages that decision 0006 gives, measured by playing. The dice are the same every time, so
 * this cannot fail by chance. Saved rolls have a file of their own, so that both run at the same time.
 */
test('hard beats medium, and medium beats easy', { timeout: 60_000 }, () => {
  const easy = average(pointsOf('easy', { games: 4000, withSavedRolls: false }));
  const medium = average(pointsOf('medium', { games: 400, withSavedRolls: false }));
  const hard = average(pointsOf('hard', { games: 400, withSavedRolls: false }));
  expect(hard - medium).toBeGreaterThan(15);
  expect(medium - easy).toBeGreaterThan(15);
  // Exact: 254.2 and 227.2. Easy must not become stronger either.
  expect(hard).toBeGreaterThan(248);
  expect(medium).toBeGreaterThan(221);
  expect(easy).toBeGreaterThan(185);
  expect(easy).toBeLessThan(195);
});
