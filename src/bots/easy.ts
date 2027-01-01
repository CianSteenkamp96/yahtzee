import type { Action, Choice, GameState, Row, Scorecard } from '../game/index.ts';
import { choices, UPPER_ROWS } from '../game/index.ts';
import { countDice } from './dice-sets.ts';
import { holdOrRoll } from './hold.ts';

/** Rows that either fit or not. Easy takes one as soon as it sees it. */
const COMPLETE: readonly Row[] = ['yahtzee', 'largeStraight', 'smallStraight', 'fullHouse'];
/** Easy uses a saved roll if no row gives this many points. */
const ENOUGH = 15;

/** What easy gives up first when no row gives points. */
const CROSSES_OUT: readonly Row[] = [
  'ones',
  'twos',
  'fourOfAKind',
  'threes',
  'fullHouse',
  'largeStraight',
  'threeOfAKind',
  'fours',
  'smallStraight',
  'fives',
  'sixes',
  'chance',
  'yahtzee',
];

/**
 * Plays casually, with a few simple rules instead of odds. It never plans: not for the upper bonus, and
 * not with saved rolls.
 */
export function easy(state: GameState): Action {
  const { turn } = state;
  const player = turn && state.players[turn.seat];
  if (!turn?.dice || !player) throw new RangeError('There are no dice to look at');

  const options = choices(player.card, turn.dice);
  const complete = COMPLETE.find((row) =>
    options.some((option) => option.row === row && option.points > 0),
  );
  if (complete) return { type: 'score', row: complete };

  const best = favourite(options);
  const hold = whatToHold(countDice(turn.dice), player.card.rows);
  const isDone = best.extraYahtzee || sum(hold) === turn.dice.length;
  const canRoll = turn.rollsLeft > 0 || (player.savedRolls > 0 && best.points < ENOUGH);
  if (isDone || !canRoll) return { type: 'score', row: best.row };
  return holdOrRoll(turn, hold);
}

const sum = (numbers: readonly number[]) => numbers.reduce((total, number) => total + number, 0);

/** The row with the most points now, even if another row would do with these dice. */
function favourite(options: readonly Choice[]): Choice {
  const [first, ...others] = [...options].sort(
    (a, b) => CROSSES_OUT.indexOf(a.row) - CROSSES_OUT.indexOf(b.row),
  );
  return others.reduce((best, next) => (next.points > best.points ? next : best), first as Choice);
}

/** Rows that need enough dice of the same number, whatever that number is. */
const SAME: readonly Row[] = ['threeOfAKind', 'fourOfAKind', 'fullHouse', 'yahtzee'];
/** Rows in which another die next to those can seem useful. */
const ONE_MORE: readonly Row[] = ['threeOfAKind', 'fourOfAKind', 'fullHouse', 'chance'];
/** With only Chance left, easy keeps dice from this number on. */
const HIGH = 4;

/** How many dice of each number easy holds. It does not see three in a row, or how likely anything is. */
function whatToHold(counts: readonly number[], rows: Scorecard['rows']): readonly number[] {
  const isOpen = (row: Row) => rows[row] === null;
  const inARow = longestStraight(counts);
  if (sum(inARow) >= 4 && isOpen('largeStraight')) return inARow;

  const wantsSame = SAME.some(isOpen);
  const useful = counts.map((count, i) => (wantsSame || isOpen(UPPER_ROWS[i] as Row) ? count : 0));
  if (sum(useful) === 0) {
    if (isOpen('smallStraight') || isOpen('largeStraight')) return inARow;
    return isOpen('chance') ? counts.map((count, i) => (i + 1 >= HIGH ? count : 0)) : useful;
  }
  const most = counts.map((_, i) =>
    i === useful.lastIndexOf(Math.max(...useful)) ? (useful[i] as number) : 0,
  );
  if (most.some((count) => count === 1 || count >= 4) || !ONE_MORE.some(isOpen)) return most;

  // Two pairs are hard to let go, even when the full house is filled.
  const pairs = counts.map((count) => (count === 2 ? count : 0));
  if (sum(pairs) === 4) return pairs;
  // A higher die next to two or three alike looks useful, but costs a roll.
  const highest = counts.findLastIndex((count) => count > 0);
  return most.map((count, i) => (i === highest ? Math.max(count, 1) : count));
}

/** One die of each number in the longest straight that is there, and of the highest one of those. */
function longestStraight(counts: readonly number[]): readonly number[] {
  let longest: number[] = [];
  let now: number[] = [];
  counts.forEach((count, i) => {
    now = count > 0 ? [...now, i] : [];
    if (now.length >= longest.length) longest = now;
  });
  return counts.map((_, i) => (longest.includes(i) ? 1 : 0));
}
