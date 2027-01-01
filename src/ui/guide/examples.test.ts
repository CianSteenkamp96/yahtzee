import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Dice } from '../../game/index.ts';
import { UPPER_ROWS } from '../../game/index.ts';
import { JOKER_STEPS, jokerChoices, pointsFor, ROW_EXAMPLES } from './examples.ts';

/** The table "What a row is worth" in docs/rules.md: what each row needs, and its points. */
const rules = new Map(
  readFileSync('docs/rules.md', 'utf8')
    .split('\n')
    .filter((line) => line.startsWith('| '))
    .slice(1)
    .map((line) => line.split('|').map((cell) => cell.trim()))
    .map(([, row = '', needs = '', points = '']) => [row, { needs, points }] as const),
);
const sum = (dice: Dice) => dice.reduce<number>((total, die) => total + die, 0);

test('the guide has an example of every row in the rules, in the same order', () => {
  expect(ROW_EXAMPLES.map(({ name }) => name)).toEqual([...rules.keys()]);
});

test.each(ROW_EXAMPLES)('the example of $name gives what the rules say', ({ name, row, dice }) => {
  const { points = '' } = rules.get(name) ?? {};
  const expected: Record<string, number> = {
    'the sum of the dice with that number': 12,
    'the sum of all dice': sum(dice),
  };
  expect(pointsFor(row, dice)).toBe(expected[points] ?? Number(points));
});

test('the numbers in the words of an example are those of the rules', () => {
  const numbers = (text: string) => text.match(/\d/g) ?? [];
  for (const { name, needs } of ROW_EXAMPLES) {
    expect(numbers(needs), name).toEqual(numbers(rules.get(name)?.needs ?? ''));
  }
});

test('a joker goes in its own upper row, then in the lower half, then in the upper half for 0', () => {
  const [own, lower, upper] = JOKER_STEPS.map(jokerChoices);
  expect(own).toEqual([{ row: 'fours', points: 20, extraYahtzee: true }]);
  expect(lower?.map(({ row, points }) => [row, points])).toEqual([
    ['threeOfAKind', 20],
    ['fourOfAKind', 20],
    ['fullHouse', 25],
    ['smallStraight', 30],
    ['largeStraight', 40],
    ['chance', 20],
  ]);
  const others = UPPER_ROWS.filter((row) => row !== 'fours');
  expect(upper?.map(({ row, points }) => [row, points])).toEqual(others.map((row) => [row, 0]));
});

test('five the same is no full house without a joker', () => {
  expect(pointsFor('fullHouse', [4, 4, 4, 4, 4])).toBe(0);
});
