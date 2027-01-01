import { describe, expect, test } from 'vitest';
import type { Dice, GameState, Player, Row } from '../game/index.ts';
import { choices, ROWS, startGame, totals, UPPER_ROWS } from '../game/index.ts';
import { cardWith, fullCardExcept, gameAt, seeded, seededDie } from '../game/testing.ts';
import { diceOf, FULL_SETS } from './dice-sets.ts';
import { byHabit, easy, TOO_COSTLY } from './easy.ts';
import {
  average,
  costByMedium,
  decisionsOf,
  exactAnswers,
  finishTurn,
  isHopeless,
  keptBy,
  takesComplete,
  turnsOf,
} from './testing.ts';

const score = (row: string) => ({ type: 'score', row });

function heldBy(player: Partial<Player>, dice: Dice, rollsLeft = 2, withSavedRolls = false) {
  const action = easy(gameAt({ players: [player], dice, rollsLeft, withSavedRolls }));
  return action.type === 'hold' ? dice.filter((_, place) => action.held[place]) : action;
}

describe('easy goes for what it sees', () => {
  test.each<[string, Dice, number[]]>([
    ['the number it has most of', [6, 6, 6, 1, 2], [6, 6, 6]],
    ['the start of a straight when all are different', [1, 2, 3, 5, 6], [1, 2, 3]],
    ['two pairs, for a full house', [2, 2, 5, 5, 6], [2, 2, 5, 5]],
    ['four in a row, for a large straight', [1, 2, 3, 4, 4], [1, 2, 3, 4]],
  ])('it holds %s', (_, dice, held) => {
    const card = cardWith({ chance: 20, smallStraight: 30 });
    expect(heldBy({ card }, dice)).toEqual(held);
  });

  test.each<[Row, Dice]>([
    ['fullHouse', [6, 6, 6, 5, 5]],
    ['smallStraight', [1, 2, 3, 4, 6]],
    ['largeStraight', [2, 3, 4, 5, 6]],
    ['yahtzee', [1, 1, 1, 1, 1]],
  ])('it takes a %s at once', (row, dice) => {
    expect(heldBy({}, dice)).toEqual(score(row));
  });

  test.each<[Dice, number[]]>([
    [
      [6, 6, 5, 1, 2],
      [6, 6],
    ],
    [
      [1, 3, 1, 5, 5],
      [1, 1, 5, 5],
    ],
    [
      [6, 6, 6, 6, 1],
      [6, 6, 6, 6],
    ],
    [
      [5, 5, 5, 1, 2],
      [5, 5, 5],
    ],
  ])('on an empty card it does not stop with %j', (dice, held) => {
    expect(heldBy({}, dice)).toEqual(held);
  });

  test.each<[string, Row[], Dice, number[]]>([
    ['Ones', ['ones'], [1, 1, 6, 6, 3], [1, 1]],
    ['Ones, without any', ['ones'], [2, 2, 6, 6, 3], []],
    ['Twos and a straight', ['twos', 'largeStraight'], [2, 6, 6, 6, 3], [2, 3]],
    ['a straight', ['largeStraight'], [6, 6, 6, 3, 4], [3, 4]],
    ['a Yahtzee', ['yahtzee'], [3, 3, 5, 5, 6], [5, 5]],
    ['Chance', ['chance'], [1, 1, 3, 4, 6], [4, 6]],
    ['a straight, with two starts', ['largeStraight'], [1, 2, 4, 5, 5], [4, 5]],
    ['a straight, without two in a row', ['largeStraight'], [6, 4, 2, 6, 2], [4]],
    ['a straight, with a 2 and a 5', ['largeStraight'], [2, 2, 5, 5, 5], [5]],
    ['a straight, with a 3 in the middle', ['largeStraight'], [1, 1, 3, 6, 6], [3]],
    ['Twos and a Yahtzee, with three 5s', ['twos', 'yahtzee'], [2, 2, 5, 5, 5], [5, 5, 5]],
    ['Ones and Chance, with high dice', ['ones', 'chance'], [1, 1, 3, 4, 5], [1, 1]],
    ['Ones and a Yahtzee', ['ones', 'yahtzee'], [1, 4, 4, 3, 6], [1]],
    ['Four of a kind', ['fourOfAKind'], [2, 2, 5, 5, 1], [5, 5]],
    ['a full house', ['fullHouse'], [3, 3, 3, 3, 1], [3, 3, 3]],
    ['a full house, with two pairs', ['fullHouse'], [2, 2, 5, 5, 6], [2, 2, 5, 5]],
    ['Three of a kind, with four 4s', ['threeOfAKind'], [4, 4, 4, 4, 1], [4, 4, 4, 4]],
    ['Twos and Fives', ['twos', 'fives'], [1, 2, 3, 4, 5], [5]],
    ['Threes, Fours and a Yahtzee', ['threes', 'fours', 'yahtzee'], [5, 3, 5, 3, 1], [3, 3]],
    ['Ones and Chance', ['ones', 'chance'], [1, 6, 6, 6, 6], [6, 6, 6, 6]],
    ['Ones and Chance, with two 1s', ['ones', 'chance'], [1, 1, 6, 6, 6], [6, 6, 6]],
    ['Four of a kind and a Yahtzee', ['fourOfAKind', 'yahtzee'], [2, 2, 2, 2, 6], [2, 2, 2, 2]],
  ])('with only %s left, it holds what that needs', (_, rows, dice, held) => {
    const card = fullCardExcept(Object.fromEntries(rows.map((row) => [row, null])));
    // Without dice to hold there is nothing to change before the roll.
    expect(heldBy({ card }, dice)).toEqual(held.length > 0 ? held : { type: 'roll' });
  });
});

describe('easy takes what is complete, whatever else it could bring', () => {
  const upper = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 5, sixes: null };

  test('a Yahtzee, although the same dice in Sixes bring the upper bonus', () => {
    const card = fullCardExcept({ ...upper, yahtzee: null });
    expect(heldBy({ card }, [6, 6, 6, 6, 6], 0)).toEqual(score('yahtzee'));
  });

  test('a small straight, although a 3 would bring the upper bonus', () => {
    const near = { ...upper, threes: null, fives: 15, sixes: 24, smallStraight: null };
    expect(heldBy({ card: fullCardExcept(near) }, [4, 1, 3, 2, 3])).toEqual(score('smallStraight'));
  });

  test('a full house, although three 6s are on their way to an extra Yahtzee', () => {
    const card = fullCardExcept({ fullHouse: null, chance: null, yahtzee: 50 });
    const player = { card, savedRolls: 3 };
    expect(heldBy(player, [6, 6, 6, 3, 3], 2, true)).toEqual(score('fullHouse'));
  });
});

test('easy takes the 100 points for an extra Yahtzee, also when no row needs these dice', () => {
  const card = fullCardExcept({ ones: null, twos: null, yahtzee: 50 });
  expect(heldBy({ card }, [4, 4, 4, 4, 4])).toMatchObject({ type: 'score' });
});

test('with only Four of a kind left, easy stops with four alike and a high die', () => {
  const card = fullCardExcept({ fourOfAKind: null });
  expect(heldBy({ card }, [6, 6, 6, 6, 6])).toEqual(score('fourOfAKind'));
  expect(heldBy({ card }, [2, 2, 2, 2, 4])).toEqual(score('fourOfAKind'));
  expect(heldBy({ card }, [2, 2, 2, 2, 3])).toEqual([2, 2, 2, 2]);
});

test('with only Three of a kind left, easy keeps high dice next to three alike', () => {
  const card = fullCardExcept({ threeOfAKind: null });
  expect(heldBy({ card }, [2, 2, 2, 6, 6])).toEqual(score('threeOfAKind'));
  expect(heldBy({ card }, [2, 2, 2, 6, 1])).toEqual([2, 2, 2, 6]);
  expect(heldBy({ card }, [2, 2, 2, 3, 1])).toEqual([2, 2, 2, 3]);
});

test('easy goes for an extra Yahtzee when it has four alike', () => {
  const card = fullCardExcept({ sixes: null, chance: null, yahtzee: 50 });
  expect(heldBy({ card }, [4, 4, 4, 4, 5])).toEqual([4, 4, 4, 4]);
  expect(heldBy({ card, savedRolls: 1 }, [6, 6, 6, 6, 5], 0, true)).toEqual([6, 6, 6, 6]);
  // Its habit alone also knows this, before the check of the cost.
  const state = gameAt({
    players: [{ card, savedRolls: 1 }],
    dice: [6, 6, 6, 6, 5],
    rollsLeft: 0,
    withSavedRolls: true,
  });
  expect(keptBy(state, byHabit(state))).toEqual([6, 6, 6, 6]);
});

describe('easy keeps what belongs together', () => {
  test.each<[string, Row[], Dice, number[]]>([
    ['Fives', ['fives'], [4, 4, 5, 4, 5], [5, 5]],
    ['Fours and Chance', ['fours', 'chance'], [4, 4, 6, 4, 6], [4, 4, 4]],
    ['Threes and Sixes', ['threes', 'sixes'], [3, 3, 1, 4, 6], [3, 3]],
    ['Four of a kind', ['fourOfAKind', 'ones'], [6, 2, 2, 6, 2], [2, 2, 2]],
  ])('with %s open it keeps all dice of a number, or none', (_, rows, dice, held) => {
    const empty = Object.fromEntries(rows.map((row) => [row, null]));
    expect(heldBy({ card: fullCardExcept({ yahtzee: 50, ...empty }) }, dice, 1)).toEqual(held);
  });

  test('the last row goes before an extra Yahtzee, until one die is missing', () => {
    const habit = (row: Row, dice: Dice) => {
      const card = fullCardExcept({ [row]: null, yahtzee: 50 });
      const state = gameAt({ players: [{ card }], dice, rollsLeft: 1 });
      return keptBy(state, byHabit(state));
    };
    expect(habit('twos', [3, 2, 5, 5, 5])).toEqual([2]);
    expect(habit('threes', [1, 1, 3, 1, 6])).toEqual([3]);
    expect(habit('threes', [1, 1, 3, 1, 1])).toEqual([1, 1, 1, 1]);
  });
});

describe('easy fills the row where the dice belong', () => {
  const scored = (rows: Row[], dice: Dice) => {
    const card = fullCardExcept(Object.fromEntries(rows.map((row) => [row, null])));
    return heldBy({ card }, dice, 0);
  };

  test.each<[string, Row[], Dice, Row]>([
    ['one 6 does not fill the Sixes', ['ones', 'sixes', 'yahtzee'], [1, 1, 1, 6, 1], 'ones'],
    ['two 6s do', ['ones', 'sixes', 'yahtzee'], [1, 1, 1, 6, 6], 'sixes'],
    ['one 6 is better than one 1', ['ones', 'sixes'], [1, 2, 3, 4, 6], 'sixes'],
    ['a poor Four of a kind', ['ones', 'fourOfAKind'], [1, 1, 1, 1, 4], 'ones'],
    ['a poor Three of a kind', ['twos', 'threeOfAKind'], [2, 2, 2, 1, 4], 'twos'],
    ['four 1s in Ones, not in Chance', ['ones', 'chance'], [1, 1, 1, 1, 5], 'ones'],
    ['three 1s in Ones, not in Chance', ['ones', 'chance'], [1, 1, 1, 2, 3], 'ones'],
    ['a good Chance', ['ones', 'chance'], [1, 1, 1, 6, 6], 'chance'],
    ['a poor Chance with only two alike', ['ones', 'chance'], [1, 1, 2, 3, 4], 'chance'],
    ['a good Three of a kind', ['twos', 'threeOfAKind'], [2, 2, 2, 5, 4], 'threeOfAKind'],
  ])('%s', (_, rows, dice, row) => {
    expect(scored(rows, dice)).toEqual(score(row));
  });

  /** Chance always gives points, so it is never crossed out. */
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
  ];
  test.each(CROSSES_OUT.slice(1).map((second, i) => [CROSSES_OUT[i] as Row, second] as const))(
    'without points it crosses out %s before %s',
    (first, second) => {
      const card = fullCardExcept({ [first]: null, [second]: null });
      const sets = Array.from({ length: FULL_SETS }, (_, set) => diceOf(set));
      const dice = sets.find((each) => choices(card, each).every(({ points }) => points === 0));
      expect(scored([first, second], dice as Dice)).toEqual(score(first));
    },
  );
});

describe('easy makes mistakes that look human', () => {
  test('it takes a small straight, although a large one is near', () => {
    expect(heldBy({}, [2, 3, 4, 5, 5])).toEqual(score('smallStraight'));
  });

  test('it keeps a higher die next to two or three alike', () => {
    expect(heldBy({}, [3, 3, 1, 4, 6])).toEqual([3, 3, 6]);
    expect(heldBy({}, [3, 3, 3, 4, 1])).toEqual([3, 3, 3, 4]);
    const card = fullCardExcept({ fullHouse: null });
    expect(heldBy({ card }, [3, 3, 1, 4, 6])).toEqual([3, 3, 6]);
    // Two equal ones are no extra die.
    expect(heldBy({ card: cardWith({ fullHouse: 25 }) }, [3, 3, 3, 6, 6])).toEqual([3, 3, 3]);
  });

  test('it cannot let two pairs go, even without a full house to fill', () => {
    expect(heldBy({ card: cardWith({ fullHouse: 25 }) }, [2, 2, 5, 5, 6])).toEqual([2, 2, 5, 5]);
    const card = fullCardExcept({ twos: null, fives: null });
    expect(heldBy({ card }, [2, 2, 5, 5, 6])).toEqual([2, 2, 5, 5]);
  });

  test('it overlooks three in a row', () => {
    const card = fullCardExcept({ smallStraight: null, largeStraight: null, sixes: null });
    expect(heldBy({ card }, [2, 3, 4, 6, 6])).toEqual([6, 6]);
    const withChance = fullCardExcept({ smallStraight: null, largeStraight: null, chance: null });
    expect(heldBy({ card: withChance }, [1, 2, 3, 5, 6])).toEqual([5, 6]);
  });

  test('it sees the upper bonus only when missing it costs more than its limit', () => {
    // It needs three 2s for the bonus.
    const upper = { ones: 2, twos: null, threes: 9, fours: 12, fives: 10, sixes: 24 };
    const card = fullCardExcept({ ...upper, yahtzee: null });
    expect(heldBy({ card }, [2, 3, 5, 5, 5], 1)).toEqual([5, 5, 5]);
    expect(heldBy({ card }, [2, 2, 5, 5, 5], 1)).toEqual([2, 2]);
  });
});

describe('easy with saved rolls', () => {
  test('it uses them as soon as the regular ones are gone', () => {
    expect(heldBy({ savedRolls: 1 }, [4, 4, 1, 2, 2], 0, true)).toEqual([4, 4, 2, 2]);
    expect(heldBy({ savedRolls: 0 }, [4, 4, 1, 2, 2], 0, true)).toMatchObject({ type: 'score' });
  });

  test('it keeps them when a row gives 15 points', () => {
    const card = cardWith({ threes: 9, chance: 20 });
    expect(heldBy({ card, savedRolls: 9 }, [3, 3, 3, 4, 1], 0, true)).toEqual([3, 3, 3, 4]);
    expect(heldBy({ card, savedRolls: 9 }, [3, 3, 3, 5, 1], 0, true)).toEqual(
      score('threeOfAKind'),
    );
  });

  test('it keeps them with three alike for a row in the upper half, but not in its last turn', () => {
    const two = fullCardExcept({ ones: null, twos: null });
    expect(heldBy({ card: two, savedRolls: 9 }, [1, 1, 1, 4, 5], 0, true)).toEqual(score('ones'));
    expect(heldBy({ card: two, savedRolls: 9 }, [1, 1, 3, 4, 5], 0, true)).toEqual([1, 1]);
    const one = fullCardExcept({ ones: null });
    expect(heldBy({ card: one, savedRolls: 9 }, [1, 1, 1, 4, 5], 0, true)).toEqual([1, 1, 1]);
  });
});

describe.each([
  ['easy', easy, 20],
  ['its habits alone', byHabit, 60],
] as const)('%s is never absurd', (_, decide, howMany) => {
  const random = seeded(5);
  /** Any rows may be filled, and the Yahtzee row with 0 or 50. */
  const cards = Array.from({ length: howMany }, () => {
    const points = (row: Row) => (row === 'yahtzee' && random() < 0.5 ? 50 : 0);
    const filled = ROWS.filter(() => random() < 0.5).slice(1);
    return cardWith(Object.fromEntries(filled.map((row) => [row, points(row)])));
  });

  const ANY_DICE: readonly Row[] = ['threeOfAKind', 'fourOfAKind', 'chance'];
  const COMPLETE: readonly Row[] = ['yahtzee', 'largeStraight', 'smallStraight', 'fullHouse'];

  test('with any dice on any card it', () => {
    for (const card of cards) {
      for (let set = 0; set < FULL_SETS; set++) {
        const dice = diceOf(set);
        const options = choices(card, dice);
        for (const rollsLeft of [0, 1, 2]) {
          const action = decide(gameAt({ players: [{ card }], dice, rollsLeft }));
          const chosen = options.find((each) => action.type === 'score' && each.row === action.row);
          const message = JSON.stringify({ card, dice, rollsLeft, action });
          // never passes up a Yahtzee, a straight or a full house,
          const complete = options.filter(
            ({ row, points }) => points > 0 && COMPLETE.includes(row),
          );
          if (complete.length > 0) expect(complete, message).toContain(chosen);
          if (options.some(({ row, points }) => row === 'yahtzee' && points > 0)) {
            expect(chosen?.row, message).toBe('yahtzee');
          }
          if (options.some(({ extraYahtzee }) => extraYahtzee)) {
            expect(chosen, message).toBeDefined();
          }
          if (!chosen) continue;
          // never fills a row that adds up all dice with low ones that belong in the upper half,
          if (ANY_DICE.includes(chosen.row) && chosen.points < 15) {
            const belongs = UPPER_ROWS.filter(
              (row, i) =>
                card.rows[row] === null && dice.filter((die) => die === i + 1).length >= 3,
            );
            expect(belongs, message).toEqual([]);
          }
          // and never takes 0 points when there are some.
          if (options.some(({ points }) => points > 0)) {
            expect(chosen.points, message).toBeGreaterThan(0);
          }
        }
      }
    }
  });
});

describe.each([false, true])('in 150 games of easy, with saved rolls %s', (withSavedRolls) => {
  const turns = turnsOf('easy', { games: 150, withSavedRolls });
  const share = (found: typeof turns) => found.length / turns.length;

  test('no turn but the last ends early with less than 20 points, except with four or five alike', () => {
    const notLast = turns.filter((_, i) => (i + 1) % ROWS.length !== 0);
    const early = notLast.filter(({ rollsLeft, points }) => rollsLeft > 0 && points < 20);
    const mostAlike = (dice: Dice) =>
      Math.max(...dice.map((die) => dice.filter((each) => each === die).length));
    expect(early.filter(({ rolled }) => mostAlike(rolled.at(-1) as Dice) < 4)).toEqual([]);
  });

  test('it never crosses out a lower row that it had on the table', () => {
    const missed = turns.filter(({ points, mostSeen }) => points === 0 && mostSeen > 0);
    expect(missed.filter(({ row }) => !UPPER_ROWS.includes(row))).toEqual([]);
    // It was after another number, and that did not work out. Exactly measured: 3 in 100 turns.
    expect(share(missed)).toBeLessThan(0.045);
  });

  test('it crosses out a row in one of six turns, and not more', () => {
    expect(share(turns.filter(({ points }) => points === 0))).toBeLessThan(0.18);
  });
});

/** Cards with one to five empty rows, often with the upper bonus near. In whole games most are rare. */
function lateCards(withSavedRolls: boolean) {
  const random = seeded(9);
  const below = (limit: number) => Math.floor(random() * limit);
  return Array.from({ length: 150 }, () => {
    const upper = UPPER_ROWS.map((row, i) => [row, (i + 1) * below(6)]);
    const empty = Array.from({ length: 1 + below(5) }, () => [ROWS[below(13)] as Row, null]);
    const card = fullCardExcept({
      yahtzee: 50 * below(2),
      ...Object.fromEntries([...upper, ...empty]),
    });
    return Array.from({ length: 30 }, () => {
      const savedRolls = withSavedRolls ? below(4) : 0;
      const dice = diceOf(below(FULL_SETS));
      return gameAt({ players: [{ card, savedRolls }], dice, rollsLeft: below(3), withSavedRolls });
    });
  }).flat();
}

describe.each([false, true])('what easy decides, with saved rolls %s', (withSavedRolls) => {
  const games = 80;
  const judge = (state: GameState) => {
    const action = easy(state);
    return { state, action, cost: costByMedium(state, action) };
  };
  const inGames = [...decisionsOf('easy', { games, withSavedRolls })].map(judge);
  const all = [...inGames, ...lateCards(withSavedRolls).map(judge)];

  test('it never rolls for nothing while another hold can still give points', () => {
    expect(all.filter(({ state, action }) => isHopeless(state, action))).toEqual([]);
  });

  test('no decision costs more than its limit, except to take what is complete', () => {
    const costly = all.filter(({ cost }) => cost > TOO_COSTLY);
    expect(costly.filter(({ state, action }) => !takesComplete(state, action))).toEqual([]);
    expect(TOO_COSTLY).toBe(10);
  });

  test('it never keeps only some dice of a number, except for a straight or a full house', () => {
    const splits = all.filter(({ state, action }) => {
      const dice = state.turn?.dice as Dice;
      const kept = keptBy(state, action);
      const count = (from: readonly number[], die: number) => from.filter((d) => d === die).length;
      const split = kept.filter((die) => count(kept, die) < count(dice, die));
      const isOpen = (row: Row) => state.players[0]?.card.rows[row] === null;
      const isForStraight =
        new Set(kept).size === kept.length && (isOpen('smallStraight') || isOpen('largeStraight'));
      const isForFullHouse = split.length === 3 && isOpen('fullHouse');
      return split.length > 0 && !isForStraight && !isForFullHouse;
    });
    expect(splits).toEqual([]);
  });

  test('a turn costs a few points', () => {
    const turns = games * ROWS.length;
    const cost = average(inGames.map((each) => each.cost)) * (inGames.length / turns);
    expect(cost).toBeGreaterThan(1);
    expect(cost).toBeLessThan(withSavedRolls ? 4.7 : 3.6);
  });
});

test.each(ROWS)('with only %s left, easy gets at least half of what is possible', (row) => {
  const card = fullCardExcept({ [row]: null });
  const start = startGame({ players: 1, withSavedRolls: false });
  const rollDie = seededDie(3);
  let points = 0;
  for (let i = 0; i < 400; i++) {
    const end = finishTurn('easy', { ...start, players: [{ card, savedRolls: 0 }] }, rollDie).state;
    points += totals((end.players[0] as Player).card).total - totals(card).total;
  }
  const possible = exactAnswers(false).restOfGame({ card, savedRolls: 0 });
  expect(points / 400).toBeGreaterThan(possible / 2);
});
