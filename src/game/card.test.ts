import { describe, expect, test } from 'vitest';
import type { Dice, Row, Scorecard } from './index.ts';
import { choices, isJoker, ROWS, scoreRow, totals } from './index.ts';
import { cardWith, frozen, fullCardExcept } from './testing.ts';

const pointsFor = (card: Scorecard, dice: Dice) =>
  Object.fromEntries(choices(card, dice).map(({ row, points }) => [row, points]));
const rowsFor = (card: Scorecard, dice: Dice) => choices(card, dice).map(({ row }) => row);

describe('what a row is worth', () => {
  test.each<[Row, Dice, number]>([
    ['ones', [1, 1, 1, 5, 6], 3],
    ['twos', [2, 3, 2, 4, 5], 4],
    ['threes', [3, 3, 3, 3, 3], 15],
    ['fours', [4, 1, 2, 3, 5], 4],
    ['fives', [5, 5, 1, 5, 5], 20],
    ['sixes', [6, 6, 1, 2, 3], 12],
    ['sixes', [1, 2, 3, 4, 5], 0],
    ['threeOfAKind', [4, 4, 1, 4, 6], 19],
    ['threeOfAKind', [4, 4, 4, 4, 6], 22],
    ['threeOfAKind', [5, 5, 5, 5, 5], 25],
    ['threeOfAKind', [4, 4, 1, 1, 6], 0],
    ['fourOfAKind', [2, 2, 6, 2, 2], 14],
    ['fourOfAKind', [2, 2, 2, 2, 2], 10],
    ['fourOfAKind', [2, 2, 2, 6, 6], 0],
    ['fullHouse', [3, 5, 3, 5, 3], 25],
    ['fullHouse', [3, 3, 3, 3, 5], 0],
    ['fullHouse', [3, 3, 5, 5, 6], 0],
    ['fullHouse', [3, 3, 3, 5, 6], 0],
    ['smallStraight', [1, 2, 3, 4, 6], 30],
    ['smallStraight', [5, 4, 4, 3, 2], 30],
    ['smallStraight', [6, 5, 4, 3, 1], 30],
    ['smallStraight', [2, 3, 4, 5, 6], 30],
    ['smallStraight', [1, 2, 3, 5, 6], 0],
    ['largeStraight', [5, 3, 1, 2, 4], 40],
    ['largeStraight', [2, 3, 4, 5, 6], 40],
    ['largeStraight', [1, 2, 3, 4, 6], 0],
    ['yahtzee', [1, 1, 1, 1, 1], 50],
    ['yahtzee', [1, 1, 1, 1, 2], 0],
    ['chance', [1, 2, 4, 6, 6], 19],
  ])('%s with %j is worth %i', (row, dice, points) => {
    expect(pointsFor(cardWith({}), dice)[row]).toBe(points);
  });

  test('five the same is not a full house or a straight while the Yahtzee row is empty', () => {
    const points = pointsFor(cardWith({}), [4, 4, 4, 4, 4]);
    expect(points).toMatchObject({ fullHouse: 0, smallStraight: 0, largeStraight: 0, yahtzee: 50 });
  });
});

describe('which rows may be chosen', () => {
  test('every empty row, and never a filled one', () => {
    expect(rowsFor(cardWith({}), [1, 2, 2, 4, 6])).toEqual(ROWS);
    expect(rowsFor(fullCardExcept({ twos: null, chance: null }), [1, 2, 2, 4, 6])).toEqual([
      'twos',
      'chance',
    ]);
  });

  test('while the Yahtzee row is empty there is no joker, and every empty row may be chosen', () => {
    const offered = choices(cardWith({ ones: 3 }), [4, 4, 4, 4, 4]);
    expect(offered.map(({ row }) => row)).toEqual(ROWS.filter((row) => row !== 'ones'));
    expect(offered.some(({ extraYahtzee }) => extraYahtzee)).toBe(false);
  });

  test('a filled Yahtzee row changes nothing for dice that are not a Yahtzee', () => {
    const offered = choices(cardWith({ yahtzee: 50 }), [4, 4, 4, 4, 1]);
    expect(offered).toHaveLength(12);
    expect(offered.find(({ row }) => row === 'fullHouse')).toEqual({
      row: 'fullHouse',
      points: 0,
      extraYahtzee: false,
    });
  });

  describe.each([
    { yahtzee: 50, extraYahtzee: true },
    { yahtzee: 0, extraYahtzee: false },
  ])('joker with $yahtzee in the Yahtzee row', ({ yahtzee, extraYahtzee }) => {
    test('1. the upper row of that number, if it is empty', () => {
      expect(choices(cardWith({ yahtzee }), [4, 4, 4, 4, 4])).toEqual([
        { row: 'fours', points: 20, extraYahtzee },
      ]);
    });

    test('2. otherwise any empty row in the lower half', () => {
      const offered = choices(cardWith({ yahtzee, fours: 0 }), [4, 4, 4, 4, 4]);
      expect(offered).toEqual([
        { row: 'threeOfAKind', points: 20, extraYahtzee },
        { row: 'fourOfAKind', points: 20, extraYahtzee },
        { row: 'fullHouse', points: 25, extraYahtzee },
        { row: 'smallStraight', points: 30, extraYahtzee },
        { row: 'largeStraight', points: 40, extraYahtzee },
        { row: 'chance', points: 20, extraYahtzee },
      ]);
    });

    test('3. otherwise any empty row in the upper half, for 0', () => {
      const card = fullCardExcept({ yahtzee, ones: null, sixes: null });
      expect(choices(card, [4, 4, 4, 4, 4])).toEqual([
        { row: 'ones', points: 0, extraYahtzee },
        { row: 'sixes', points: 0, extraYahtzee },
      ]);
    });
  });
});

test('a Yahtzee is a joker when the Yahtzee row is filled, with 50 or with 0', () => {
  const fours: Dice = [4, 4, 4, 4, 4];
  expect(isJoker(cardWith({ yahtzee: 50 }), fours)).toBe(true);
  expect(isJoker(cardWith({ yahtzee: 0 }), fours)).toBe(true);
  expect(isJoker(cardWith({}), fours)).toBe(false);
  expect(isJoker(cardWith({ yahtzee: 50 }), [4, 4, 4, 4, 1])).toBe(false);
});

describe('scoring a row', () => {
  test('fills that row, and leaves the given card alone', () => {
    const card = frozen(cardWith({ ones: 3 }));
    expect(scoreRow(card, [6, 6, 6, 1, 2], 'sixes')).toEqual(cardWith({ ones: 3, sixes: 18 }));
  });

  test('an extra Yahtzee counts when the Yahtzee row holds 50, also for a row worth 0', () => {
    const first = scoreRow(cardWith({ yahtzee: 50 }), [2, 2, 2, 2, 2], 'twos');
    expect(first).toEqual(cardWith({ yahtzee: 50, twos: 10 }, 1));
    const card = fullCardExcept({ yahtzee: 50, ones: null });
    expect(scoreRow(card, [2, 2, 2, 2, 2], 'ones')).toEqual({
      ...fullCardExcept({ yahtzee: 50 }),
      extraYahtzees: 1,
    });
  });

  test('the first Yahtzee, and one after a 0 in the Yahtzee row, are not extra', () => {
    expect(scoreRow(cardWith({}), [2, 2, 2, 2, 2], 'yahtzee').extraYahtzees).toBe(0);
    expect(scoreRow(cardWith({ yahtzee: 0 }), [2, 2, 2, 2, 2], 'twos').extraYahtzees).toBe(0);
  });

  test('a row that may not be chosen is an error', () => {
    expect(() => scoreRow(cardWith({ ones: 3 }), [1, 1, 2, 3, 4], 'ones')).toThrow(RangeError);
    expect(() => scoreRow(cardWith({ yahtzee: 50 }), [1, 1, 1, 1, 1], 'chance')).toThrow(
      RangeError,
    );
  });
});

describe('totals', () => {
  test('an empty card is worth nothing', () => {
    expect(totals(cardWith({}))).toEqual({
      upper: 0,
      upperBonus: 0,
      lower: 0,
      extraYahtzeeBonus: 0,
      total: 0,
    });
  });

  test('the upper bonus is 35 points once for 63 or more in the upper half', () => {
    const almost = { ones: 2, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 };
    expect(totals(cardWith(almost))).toMatchObject({ upper: 62, upperBonus: 0, total: 62 });
    const enough = { ...almost, ones: 3 };
    expect(totals(cardWith(enough))).toMatchObject({ upper: 63, upperBonus: 35, total: 98 });
    const all = { ones: 5, twos: 10, threes: 15, fours: 20, fives: 25, sixes: 30 };
    expect(totals(cardWith(all))).toMatchObject({ upper: 105, upperBonus: 35, total: 140 });
  });

  test('extra Yahtzees give 100 each, and do not help towards the upper bonus', () => {
    expect(totals(cardWith({ yahtzee: 50, twos: 10, chance: 20 }, 2))).toEqual({
      upper: 10,
      upperBonus: 0,
      lower: 70,
      extraYahtzeeBonus: 200,
      total: 280,
    });
  });

  test('the best possible card: 13 Yahtzees', () => {
    const card = cardWith(
      {
        ...{ ones: 5, twos: 10, threes: 15, fours: 20, fives: 25, sixes: 30 },
        ...{ threeOfAKind: 30, fourOfAKind: 30, fullHouse: 25, smallStraight: 30 },
        ...{ largeStraight: 40, yahtzee: 50, chance: 30 },
      },
      12,
    );
    expect(totals(card).total).toBe(1575);
  });
});
