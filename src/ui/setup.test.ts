import { expect, test } from 'vitest';
import { setupFor } from './setup.ts';

const WISH = { bots: 0, level: 'hard', withSavedRolls: true } as const;

test('the only person is "you"', () => {
  const { seats, you, withSavedRolls } = setupFor({ ...WISH, people: 1, bots: 2 });
  expect(you).toBe(0);
  expect(withSavedRolls).toBe(true);
  expect(seats).toEqual([
    { kind: 'person', name: 'You' },
    { kind: 'bot', name: 'Dot', level: 'hard' },
    { kind: 'bot', name: 'Pip', level: 'hard' },
  ]);
});

test('with several people nobody is, so nobody gets the games of someone else', () => {
  const { seats, you } = setupFor({ ...WISH, people: 2 });
  expect(you).toBeNull();
  expect(seats.map(({ name }) => name)).toEqual(['Player 1', 'Player 2']);
});

test('the largest table has six different names, also where there is little room', () => {
  const names = setupFor({ ...WISH, people: 1, bots: 5 }).seats.map(({ name }) => name);
  expect(new Set(names).size).toBe(6);
  for (const name of names) expect(name.length).toBeLessThanOrEqual(5);
});
