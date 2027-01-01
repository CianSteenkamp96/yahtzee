import { describe, expect, test } from 'vitest';
import { statisticsOf } from '../../stats/index.ts';
import { madeUp } from '../../stats/testing.ts';
import { saysGame, share, time } from './words.ts';

describe('a share', () => {
  test.each([
    [0, 9, '0%'],
    [1, 3, '33%'],
    [2, 3, '67%'],
    [9, 9, '100%'],
    [1, 200, '1%'],
    [1, 201, '<1%'],
    [200, 201, '>99%'],
    [199, 201, '99%'],
  ])('of %i in %i is %s, and never a wrong 0 or 100', (part, all, says) => {
    expect(share(part, all)).toBe(says);
  });
});

test.each([
  [0, '0 s'],
  [59_400, '59 s'],
  [59_600, '1 min'],
  [168_800, '3 min'],
  [59.6 * 60_000, '1 h'],
  [3_600_000 * 2 + 60_000 * 5, '2 h 5 min'],
  [3_600_000 * 1234, '1,234 h'],
])('%i ms is %s', (ms, says) => {
  expect(time(ms)).toBe(says);
});

test('a game in the graph has its points, result and day, and its kind if there are both', () => {
  const finishedAt = Date.UTC(2026, 7, 2, 12) / 60_000;
  const [game] = statisticsOf([madeUp({ finishedAt, points: [218, 300] })], 'all').last;
  if (!game) throw new Error('No game');
  expect(saysGame(game, false)).toBe('218, lost, 2 Aug 2026');
  expect(saysGame(game, true)).toBe('218, lost, 2 Aug 2026, without saved rolls');
  expect(saysGame({ ...game, withSavedRolls: true, result: 'alone' }, true)).toBe(
    '218, alone, 2 Aug 2026, with saved rolls',
  );
});
