import type { Dice, Row } from './rows.ts';
import { isYahtzee, ROWS, sum, UPPER_ROWS, worth } from './rows.ts';

/** Points for `UPPER_BONUS_FROM` or more in the upper half. */
export const UPPER_BONUS = 35;
export const UPPER_BONUS_FROM = 63;
/** Points on top for each extra Yahtzee. */
export const EXTRA_YAHTZEE_POINTS = 100;

export type Scorecard = {
  /** The points in each row, or `null` while it is empty. */
  readonly rows: Readonly<Record<Row, number | null>>;
  /** How many there were, not their points. */
  readonly extraYahtzees: number;
};

/** A row that may be chosen now, and what it is worth. */
export type Choice = {
  readonly row: Row;
  readonly points: number;
  /** If choosing it also gives the 100 points for an extra Yahtzee. */
  readonly extraYahtzee: boolean;
};

export const emptyCard = (): Scorecard => ({
  rows: Object.fromEntries(ROWS.map((row) => [row, null])) as Record<Row, null>,
  extraYahtzees: 0,
});

export const filledRows = (card: Scorecard): number =>
  ROWS.filter((row) => card.rows[row] !== null).length;

/** The empty rows that the joker rules leave for a Yahtzee of this number. */
function jokerRows(empty: readonly Row[], number: number): readonly Row[] {
  const own = empty.filter((row) => row === UPPER_ROWS[number - 1]);
  if (own.length > 0) return own;
  const lower = empty.filter((row) => !UPPER_ROWS.includes(row));
  return lower.length > 0 ? lower : empty;
}

/** If another Yahtzee gives points on top. */
export const canHaveExtraYahtzee = (card: Scorecard): boolean => card.rows.yahtzee === 50;

/** If these dice are a Yahtzee that counts as a full house or straight, under the joker rules. */
export const isJoker = (card: Scorecard, dice: Dice): boolean =>
  isYahtzee(dice) && card.rows.yahtzee !== null;

/** The rows that may be chosen with these dice. An empty row that is missing is blocked by the joker rules. */
export function choices(card: Scorecard, dice: Dice): readonly Choice[] {
  const empty = ROWS.filter((row) => card.rows[row] === null);
  const joker = isJoker(card, dice);
  const extraYahtzee = joker && canHaveExtraYahtzee(card);
  const allowed = joker ? jokerRows(empty, dice[0]) : empty;
  return allowed.map((row) => ({ row, points: worth(dice, row, joker), extraYahtzee }));
}

/** The card after scoring these dice in a row. Throws if that row may not be chosen. */
export function scoreRow(card: Scorecard, dice: Dice, row: Row): Scorecard {
  const choice = choices(card, dice).find((option) => option.row === row);
  if (!choice) throw new RangeError(`The row ${row} may not be chosen`);
  return {
    rows: { ...card.rows, [row]: choice.points },
    extraYahtzees: card.extraYahtzees + (choice.extraYahtzee ? 1 : 0),
  };
}

/** The points on a card, also halfway through a game. */
export function totals(card: Scorecard) {
  const pointsIn = (rows: readonly Row[]) => sum(rows.map((row) => card.rows[row] ?? 0));
  const upper = pointsIn(UPPER_ROWS);
  const upperBonus = upper >= UPPER_BONUS_FROM ? UPPER_BONUS : 0;
  const lower = pointsIn(ROWS) - upper;
  const extraYahtzeeBonus = EXTRA_YAHTZEE_POINTS * card.extraYahtzees;
  const total = upper + upperBonus + lower + extraYahtzeeBonus;
  return { upper, upperBonus, lower, extraYahtzeeBonus, total };
}
