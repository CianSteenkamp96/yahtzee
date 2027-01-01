import type { Action, GameState, Row } from '../game/index.ts';
import { ROWS } from '../game/index.ts';
import type { Outlook } from './look-ahead.ts';
import { lookAhead } from './look-ahead.ts';

/** What the best possible player gets in each row on average, by T. Verhoeff. Decision 0006 has the link. */
const USUAL_POINTS: Record<Row, number> = {
  ones: 1.88,
  twos: 5.28,
  threes: 8.57,
  fours: 12.16,
  fives: 15.69,
  sixes: 19.19,
  threeOfAKind: 21.66,
  fourOfAKind: 13.1,
  fullHouse: 22.59,
  smallStraight: 29.46,
  largeStraight: 32.71,
  yahtzee: 16.87,
  chance: 22.01,
};
/** Enough to keep a full house, and to cross out Ones rather than Sixes. */
const PART_THAT_COUNTS = 0.3;
/** Medium does not plan with saved rolls. It uses one when that gives more than this. */
const SAVED_ROLL_POINTS = 4;

/** Plays sensibly, but looks only at the current turn. Two fixed habits take the place of a plan. */
export const medium = (state: GameState): Action => lookAhead(state, mediumOutlook());

export const mediumOutlook =
  (): Outlook =>
  ({ filled }, mostSaved) => {
    const empty = ROWS.filter((_, i) => !(filled & (1 << i)));
    const usual = empty.reduce((total, row) => total + USUAL_POINTS[row], 0) * PART_THAT_COUNTS;
    // Without the option, `mostSaved` is 0.
    return Array.from({ length: mostSaved + 1 }, (_, saved) => usual + saved * SAVED_ROLL_POINTS);
  };
