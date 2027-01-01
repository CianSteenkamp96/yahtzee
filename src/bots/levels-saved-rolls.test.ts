import { expect, test } from 'vitest';
import { average, pointsOf } from './testing.ts';

/**
 * The averages that decision 0006 gives, measured by playing. The dice are the same every time, so
 * this cannot fail by chance. The other half is in levels.test.ts.
 */
test('hard beats medium, and medium beats easy, with saved rolls', { timeout: 60_000 }, () => {
  const easy = average(pointsOf('easy', { games: 4000, withSavedRolls: true }));
  const medium = average(pointsOf('medium', { games: 400, withSavedRolls: true }));
  const hard = average(pointsOf('hard', { games: 400, withSavedRolls: true }));
  expect(hard - medium).toBeGreaterThan(25);
  expect(medium - easy).toBeGreaterThan(25);
  // Exact: 357.4 and 270.6. Easy must not become stronger either.
  expect(hard).toBeGreaterThan(350);
  expect(medium).toBeGreaterThan(265);
  expect(easy).toBeGreaterThan(197);
  expect(easy).toBeLessThan(208);
});
