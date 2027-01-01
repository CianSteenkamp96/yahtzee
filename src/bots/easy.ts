import type { Action, Choice, GameState, Row } from '../game/index.ts';
import { canHaveExtraYahtzee, choices, ROWS, UPPER_ROWS } from '../game/index.ts';
import { countDice } from './dice-sets.ts';
import { holdOrRoll } from './hold.ts';
import { bestAction, costOf, weigh } from './look-ahead.ts';
import { mediumOutlook } from './medium.ts';

/** When a habit costs more points than this, easy sees that it is a bad idea. */
export const TOO_COSTLY = 10;

/** Rows that either fit or not. Easy takes one as soon as it sees it. */
const COMPLETE: readonly Row[] = ['yahtzee', 'largeStraight', 'smallStraight', 'fullHouse'];
/** Easy does not use saved rolls when a row gives this many points, */
const ENOUGH = 15;
/** or when it has this many dice for a row in the upper half. */
const ENOUGH_ALIKE = 3;

/** Rows that add up all dice. With low ones they give little. */
const ANY_DICE: readonly Row[] = ['threeOfAKind', 'fourOfAKind', 'chance'];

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
  'yahtzee',
  'smallStraight',
  'fives',
  'sixes',
  'chance',
];

/**
 * Plays casually, by fixed habits. Only when a habit would cost a lot does it do what medium does. So
 * its mistakes stay small, also in positions that nobody thought of. What is complete it always takes:
 * to pass up a Yahtzee looks absurd, even when the same dice can give more.
 */
export function easy(state: GameState): Action {
  const { card, dice } = lookAt(state);
  const complete = completeRow(choices(card, dice));
  if (complete) return { type: 'score', row: complete };

  const action = byHabit(state);
  const weighed = weigh(state, mediumOutlook());
  return costOf(state, action, weighed) > TOO_COSTLY ? bestAction(state, weighed) : action;
}

function lookAt({ turn, players }: GameState) {
  const player = turn && players[turn.seat];
  if (!turn?.dice || !player) throw new RangeError('There are no dice to look at');
  return { ...player, turn, dice: turn.dice };
}

const completeRow = (options: readonly Choice[]): Row | undefined =>
  COMPLETE.find((row) => options.some((option) => option.row === row && option.points > 0));

/**
 * Picks one row to go for, and holds dice for that row. It uses no odds and never plans: not for the
 * upper bonus, and not with saved rolls.
 */
export function byHabit(state: GameState): Action {
  const { card, savedRolls, turn, dice } = lookAt(state);
  const options = choices(card, dice);
  const complete = completeRow(options);
  if (complete) return { type: 'score', row: complete };

  const counts = countDice(dice);
  const most = Math.max(...counts);
  const best = favourite(options, counts);
  const open = ROWS.filter((row) => card.rows[row] === null);
  // Another Yahtzee gives 100 points, so that row can still be a goal after it is filled. The last
  // row goes first, unless only one die is missing.
  const goesForExtra = canHaveExtraYahtzee(card) && (open.length > 1 || most >= 4);
  const wanted: readonly Row[] = goesForExtra ? [...open, 'yahtzee'] : open;
  const hold = whatToHold(counts, wanted, open.length === 1);
  const isDone = sum(hold) === dice.length;
  const alike = counts[UPPER_ROWS.indexOf(best.row)] ?? 0;
  // With four alike and a Yahtzee that still counts, no row is good enough to stop for.
  const isOneShort = wanted.includes('yahtzee') && most === 4;
  const isGood = best.points >= ENOUGH || alike >= ENOUGH_ALIKE;
  const isEnough = open.length > 1 && isGood && !isOneShort;
  const canRoll = turn.rollsLeft > 0 || (savedRolls > 0 && !isEnough);
  if (isDone || !canRoll) return { type: 'score', row: best.row };
  return holdOrRoll(turn, hold);
}

const sum = (numbers: readonly number[]) => numbers.reduce((total, number) => total + number, 0);

/** The row with the most points now, even if another row would do with these dice. */
function favourite(options: readonly Choice[], counts: readonly number[]): Choice {
  const ranked = [...options].sort(
    (a, b) => CROSSES_OUT.indexOf(a.row) - CROSSES_OUT.indexOf(b.row),
  );
  const [first, ...others] = ranked.filter(({ row, points }) => !isWaste(row, points));
  return others.reduce((best, next) => (next.points > best.points ? next : best), first as Choice);

  /** If these dice clearly belong in another empty row: the one of the number that there is most of. */
  function isWaste(row: Row, points: number): boolean {
    const inUpper = (one: Row) => counts[UPPER_ROWS.indexOf(one)] ?? 0;
    const most = Math.max(0, ...options.map((option) => inUpper(option.row)));
    if (UPPER_ROWS.includes(row)) return inUpper(row) === 1 && most > 1;
    return ANY_DICE.includes(row) && most >= 3 && points < ENOUGH;
  }
}

/** A row to go for, and the dice to hold for it. */
type Goal = {
  /** How many dice of each number. */
  readonly hold: readonly number[];
  /** How near it looks. About the number of dice that fit already. */
  readonly near: number;
  /** If a higher die next to the same ones can seem useful. */
  readonly likesExtra?: boolean;
};

/** With as many dice, these lower rows look nearer than the row of that number. They can give more. */
const TEMPTS = 0.1;
/** Dice from this number on are high. */
const HIGH = 4;

/** Rows that can give points with two pairs and any other die of those two numbers. */
const PAIRS: readonly Row[] = ['fullHouse', 'threeOfAKind'];

/** How many dice of each number easy holds: those for the row that looks nearest. */
function whatToHold(
  counts: readonly number[],
  open: readonly Row[],
  isLastRow: boolean,
): readonly number[] {
  // Habit: two pairs are hard to let go, as long as both can still give points.
  const pairs = counts.map((count) => (count === 2 ? count : 0));
  const isUseful = (_: number, i: number) => pairs[i] === 0 || open.includes(UPPER_ROWS[i] as Row);
  const fitsPairs = PAIRS.some((each) => open.includes(each)) || pairs.every(isUseful);
  if (sum(pairs) === 4 && fitsPairs) return pairs;

  const { hold, likesExtra } = open
    .map((each) => goalFor(each, counts, isLastRow))
    .reduce((best, next) => (next.near > best.near ? next : best));
  // Habit: a higher die next to two or three alike looks useful, but costs a roll.
  const highest = counts.findLastIndex((count) => count > 0);
  const isExtra = likesExtra && counts[highest] === 1 && (sum(hold) === 2 || sum(hold) === 3);
  return isExtra ? hold.map((count, i) => (i === highest ? 1 : count)) : hold;
}

function goalFor(row: Row, counts: readonly number[], isLastRow: boolean): Goal {
  const number = UPPER_ROWS.indexOf(row);
  // With as many dice, the highest number looks best.
  if (number >= 0)
    return { hold: only(number, counts), near: (counts[number] ?? 0) + number / 100 };

  const most = counts.lastIndexOf(Math.max(...counts));
  const same = only(most, counts);
  const count = sum(same);
  const high = counts.map((each, i) => (i + 1 >= HIGH ? each : 0));
  const straight = longestStraight(counts);
  switch (row) {
    case 'threeOfAKind':
    case 'fourOfAKind': {
      // Once the row fits, the other dice only add points. Then high ones are good enough. With three
      // alike easy still hopes for more of them, unless this is its last row.
      const fits = count === 4 || (count === 3 && row === 'threeOfAKind' && isLastRow);
      return {
        hold: fits ? same.map((each, i) => each || (high[i] as number)) : same,
        near: count + TEMPTS,
        likesExtra: true,
      };
    }
    case 'fullHouse':
      return {
        hold: same.map((each) => Math.min(each, 3)),
        near: Math.min(count, 3) + TEMPTS,
        likesExtra: true,
      };
    case 'yahtzee':
      // Four alike look nearer to a Yahtzee than to anything else, and two do not look near at all.
      return { hold: same, near: count >= 4 ? count + 0.5 : count === 3 ? 2.5 : 1 };
    case 'chance':
      // Without three alike, high dice look a bit better than one die for a row in the upper half.
      return { hold: high, near: count >= 3 && most + 1 >= HIGH ? count - 0.6 : 1.5 };
    default:
      // Habit: three in a row is overlooked as long as there is something else to go for.
      return { hold: straight, near: sum(straight) >= 4 ? 4 : 1.2 };
  }
}

const only = (number: number, counts: readonly number[]) =>
  counts.map((count, i) => (i === number ? count : 0));

/** A straight needs a 3 and a 4, and can do without a 1 or a 6. */
const fromMiddle = (places: readonly number[]) =>
  Math.abs(sum(places) / places.length - (UPPER_ROWS.length - 1) / 2);

/** One die of each number in the longest row of numbers, and the one nearest to the middle of those. */
function longestStraight(counts: readonly number[]): readonly number[] {
  let longest: number[] = [];
  let now: number[] = [];
  counts.forEach((count, i) => {
    now = count > 0 ? [...now, i] : [];
    const isNearer = now.length === longest.length && fromMiddle(now) <= fromMiddle(longest);
    if (now.length > longest.length || isNearer) longest = now;
  });
  return counts.map((_, i) => (longest.includes(i) ? 1 : 0));
}
