import { expect, test } from 'vitest';
import { scaleOf } from './scale.ts';

test.each([
  ['a few that are close', [212, 245, 188], [150, 200, 250]],
  ['far apart', [137, 444], [100, 200, 300, 400, 500]],
  ['very far apart', [95, 812], [0, 250, 500, 750, 1000]],
  ['all the same', [200, 200], [200, 250, 300]],
  ['all 0', [0, 0], [0, 50, 100]],
  ['above 1,000', [1143, 1463], [1100, 1200, 1300, 1400, 1500]],
])('the lines of the graph are at round numbers with scores %s', (_, scores, lines) => {
  expect(scaleOf(scores)).toEqual(lines);
});

test.each([
  [0, 1e12],
  [1e300, 1e300],
  [0, Number.MAX_VALUE],
])('scores of %d and %d, from a strange record, do not stop the page', (low, high) => {
  expect(scaleOf([low, high]).length).toBeLessThanOrEqual(5);
});

test('every score is between the lowest and the highest line, and there are 3 to 5', () => {
  for (let low = 0; low < 1500; low += 37) {
    for (let high = low; high < 1600; high += 41) {
      const lines = scaleOf([high, low]);
      expect(lines[0]).toBeLessThanOrEqual(low);
      expect(lines.at(-1)).toBeGreaterThanOrEqual(high);
      expect(lines.length).toBeGreaterThanOrEqual(3);
      expect(lines.length).toBeLessThanOrEqual(5);
    }
  }
});
