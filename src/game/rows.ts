export type Die = 1 | 2 | 3 | 4 | 5 | 6;
export type Dice = readonly [Die, Die, Die, Die, Die];

/** Ones to Sixes. */
const UPPER = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'] as const;
const LOWER = [
  'threeOfAKind',
  'fourOfAKind',
  'fullHouse',
  'smallStraight',
  'largeStraight',
  'yahtzee',
  'chance',
] as const;

export type Row = (typeof UPPER)[number] | (typeof LOWER)[number];
export const UPPER_ROWS: readonly Row[] = UPPER;
/** All 13 score rows, in the order of the scorecard. */
export const ROWS: readonly Row[] = [...UPPER, ...LOWER];

/** The rows that are worth the same whenever the dice fit. */
const FIXED_POINTS: Partial<Record<Row, number>> = {
  fullHouse: 25,
  smallStraight: 30,
  largeStraight: 40,
  yahtzee: 50,
};

const FACES: readonly Die[] = [1, 2, 3, 4, 5, 6];

export const sum = (numbers: readonly number[]) =>
  numbers.reduce((total, number) => total + number, 0);

export const isYahtzee = (dice: Dice) => dice.every((die) => die === dice[0]);

/** The length of the longest row of numbers that follow each other. */
function longestStraight(dice: Dice): number {
  let longest = 0;
  let length = 0;
  for (const face of FACES) {
    length = dice.includes(face) ? length + 1 : 0;
    longest = Math.max(longest, length);
  }
  return longest;
}

/** If the dice are what a row in the lower half needs. */
function fits(dice: Dice, row: Row, joker: boolean): boolean {
  const counts = FACES.map((face) => dice.filter((die) => die === face).length);
  const most = Math.max(...counts);
  switch (row) {
    case 'threeOfAKind':
      return most >= 3;
    case 'fourOfAKind':
      return most >= 4;
    case 'fullHouse':
      return joker || (counts.includes(3) && counts.includes(2));
    case 'smallStraight':
      return joker || longestStraight(dice) >= 4;
    case 'largeStraight':
      return joker || longestStraight(dice) === 5;
    case 'yahtzee':
      return most === 5;
    default:
      return true;
  }
}

/** What these dice give in a row. If the row may be chosen is decided in `card.ts`. */
export function worth(dice: Dice, row: Row, joker: boolean): number {
  const number = UPPER_ROWS.indexOf(row) + 1;
  if (number > 0) return sum(dice.filter((die) => die === number));
  return fits(dice, row, joker) ? (FIXED_POINTS[row] ?? sum(dice)) : 0;
}

/** If there are dice that give these points in this row. */
export function isPossible(row: Row, points: number): boolean {
  if (!Number.isInteger(points)) return false;
  const number = UPPER_ROWS.indexOf(row) + 1;
  if (number > 0) return points >= 0 && points <= 5 * number && points % number === 0;
  if (points === 0) return row !== 'chance';
  const fixed = FIXED_POINTS[row];
  return fixed === undefined ? points >= 5 && points <= 30 : points === fixed;
}
