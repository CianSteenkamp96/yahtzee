import type { Dice, Row, Scorecard } from '../../game/index.ts';
import { choices, ROWS, startGame, UPPER_ROWS } from '../../game/index.ts';
import { ROW_NAMES } from '../game/words.ts';

/** What the rules give for these dice. The guide never says a number of points by itself. */
export function pointsFor(row: Row, dice: Dice, filled: readonly Row[] = []): number {
  const found = choices(cardWith(filled), dice).find((choice) => choice.row === row);
  if (!found) throw new RangeError(`${row} may not be chosen`);
  return found.points;
}

/** A card where these rows are filled. The Yahtzee row holds 50, and the others 0. */
function cardWith(filled: readonly Row[]): Scorecard {
  const [player] = startGame({ players: 1, withSavedRolls: false }).players;
  const points = (row: Row) => (row === 'yahtzee' ? pointsFor('yahtzee', [1, 1, 1, 1, 1]) : 0);
  const rows = Object.fromEntries(filled.map((row) => [row, points(row)]));
  const card = player?.card as Scorecard;
  return { ...card, rows: { ...card.rows, ...rows } };
}

export type RowExample = {
  readonly row: Row;
  readonly name: string;
  readonly needs: string;
  readonly dice: Dice;
};
const example = (row: Row, needs: string, dice: Dice, name = ROW_NAMES[row]): RowExample => ({
  row,
  name,
  needs,
  dice,
});

export const ROW_EXAMPLES: readonly RowExample[] = [
  example('fours', 'The sum of that number. Here Fours', [4, 4, 4, 2, 6], 'Ones to Sixes'),
  example('threeOfAKind', '3 the same: the sum of all dice', [5, 5, 5, 2, 3]),
  example('fourOfAKind', '4 the same: the sum of all dice', [2, 2, 2, 2, 6]),
  example('fullHouse', '3 of one number, 2 of another', [3, 3, 3, 6, 6]),
  example('smallStraight', '4 in a row', [1, 2, 3, 4, 6]),
  example('largeStraight', '5 in a row', [2, 3, 4, 5, 6]),
  example('yahtzee', '5 the same', [6, 6, 6, 6, 6]),
  example('chance', 'Anything: the sum of all dice', [1, 3, 4, 6, 6]),
];

export const JOKER_DICE: Dice = [4, 4, 4, 4, 4];
const LOWER_ROWS = ROWS.filter((row) => !UPPER_ROWS.includes(row));

type JokerStep = {
  /** When this step counts. */
  readonly when: string;
  readonly goes: string;
  /** What is filled before it. */
  readonly filled: readonly Row[];
};
export const JOKER_STEPS: readonly JokerStep[] = [
  { when: 'Fours is empty', goes: 'it goes in Fours', filled: ['yahtzee'] },
  {
    when: 'Fours is filled',
    goes: 'it goes in any empty row of the lower half',
    filled: ['yahtzee', 'fours'],
  },
  {
    when: 'The lower half is filled too',
    goes: 'it goes in another empty row of the upper half',
    filled: ['fours', ...LOWER_ROWS],
  },
];

/** The rows that the joker may have then, and what each is worth. */
export const jokerChoices = ({ filled }: JokerStep) => choices(cardWith(filled), JOKER_DICE);
