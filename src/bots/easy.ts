import type { Action, Choice, GameState, Row, Scorecard } from '../game/index.ts';
import { choices } from '../game/index.ts';
import { countDice } from './dice-sets.ts';
import { holdOrRoll } from './hold.ts';

/** Easy is happy with this many points, and then does not roll again. */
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
 * not with saved rolls. Those it uses as soon as the regular ones are gone, until it has enough points.
 */
export function easy(state: GameState): Action {
  const { turn } = state;
  const player = turn && state.players[turn.seat];
  if (!turn?.dice || !player) throw new RangeError('There are no dice to look at');

  const best = favourite(choices(player.card, turn.dice));
  const hold = whatToHold(countDice(turn.dice), player.card.rows);
  const holdsAll = sum(hold) === turn.dice.length;
  const canRoll = turn.rollsLeft + player.savedRolls > 0;
  if (!canRoll || holdsAll || best.points >= ENOUGH) return { type: 'score', row: best.row };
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

/** How many dice of each number easy holds. It does not see three in a row, or that a row is filled. */
function whatToHold(counts: readonly number[], rows: Scorecard['rows']): readonly number[] {
  const start = [0, 1, 2].find((face) => counts.slice(face, face + 4).every((count) => count > 0));
  if (start !== undefined && rows.largeStraight === null) {
    return counts.map((_, face) => (face >= start && face < start + 4 ? 1 : 0));
  }
  const pairs = counts.filter((count) => count >= 2).length;
  if (pairs === 2 && rows.fullHouse === null)
    return counts.map((count) => (count >= 2 ? count : 0));

  const most = Math.max(...counts);
  const face = counts.lastIndexOf(most);
  // A high die next to a pair looks useful, but costs a roll.
  const extra = most === 2 ? counts.findLastIndex((count, other) => count > 0 && other > face) : -1;
  return counts.map((count, other) => (other === face ? count : other === extra ? 1 : 0));
}
