import { describe, expect, test } from 'vitest';
import type { Dice, Player, Row } from '../game/index.ts';
import { choices, ROWS, startGame, totals, UPPER_ROWS } from '../game/index.ts';
import { cardWith, fullCardExcept, gameAt, seeded, seededDie } from '../game/testing.ts';
import { diceOf, FULL_SETS } from './dice-sets.ts';
import { easy } from './easy.ts';
import { exactAnswers, finishTurn, turnsOf } from './testing.ts';

const score = (row: string) => ({ type: 'score', row });

function heldBy(player: Partial<Player>, dice: Dice, rollsLeft = 2, withSavedRolls = false) {
  const action = easy(gameAt({ players: [player], dice, rollsLeft, withSavedRolls }));
  return action.type === 'hold' ? dice.filter((_, place) => action.held[place]) : action;
}

describe('easy goes for what it sees', () => {
  test.each<[string, Dice, number[]]>([
    ['the number it has most of', [6, 6, 6, 1, 2], [6, 6, 6]],
    ['the highest number when all are different', [1, 2, 3, 5, 6], [6]],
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
    ['Twos and a straight', ['twos', 'largeStraight'], [2, 6, 6, 6, 3], [2]],
    ['a straight', ['largeStraight'], [6, 6, 6, 3, 4], [3, 4]],
    ['a Yahtzee', ['yahtzee'], [3, 3, 5, 5, 6], [5, 5]],
    ['Chance', ['chance'], [1, 1, 1, 5, 6], [5, 6]],
  ])('with only %s left, it holds what that needs', (_, rows, dice, held) => {
    const card = fullCardExcept(Object.fromEntries(rows.map((row) => [row, null])));
    // Without dice to hold there is nothing to change before the roll.
    expect(heldBy({ card }, dice)).toEqual(held.length > 0 ? held : { type: 'roll' });
  });
});

test('easy takes the 100 points for an extra Yahtzee, also when no row needs these dice', () => {
  const card = fullCardExcept({ ones: null, twos: null, yahtzee: 50 });
  expect(heldBy({ card }, [4, 4, 4, 4, 4])).toMatchObject({ type: 'score' });
});

describe('easy makes mistakes that look human', () => {
  test('it takes a small straight, although a large one is near', () => {
    expect(heldBy({}, [2, 3, 4, 5, 5])).toEqual(score('smallStraight'));
  });

  test('it keeps a higher die next to two or three alike', () => {
    expect(heldBy({}, [3, 3, 1, 4, 6])).toEqual([3, 3, 6]);
    expect(heldBy({}, [3, 3, 3, 4, 1])).toEqual([3, 3, 3, 4]);
    expect(heldBy({ card: cardWith({ fullHouse: 25 }) }, [3, 3, 3, 6, 6])).toEqual([3, 3, 3, 6]);
  });

  test('it cannot let two pairs go, even without a full house to fill', () => {
    expect(heldBy({ card: cardWith({ fullHouse: 25 }) }, [2, 2, 5, 5, 6])).toEqual([2, 2, 5, 5]);
  });

  test('it overlooks three in a row', () => {
    const card = fullCardExcept({ smallStraight: null, largeStraight: null, yahtzee: null });
    expect(heldBy({ card }, [2, 3, 4, 6, 6])).toEqual([6, 6]);
  });

  test('it does not see that the upper bonus is near', () => {
    const upper = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: null };
    const card = fullCardExcept({ ...upper, threes: null, chance: null });
    const state = gameAt({ players: [{ card }], dice: [6, 6, 6, 5, 4], rollsLeft: 0 });
    expect(easy(state)).toEqual(score('chance'));
  });
});

describe('easy with saved rolls', () => {
  test('it uses them as soon as the regular ones are gone', () => {
    expect(heldBy({ savedRolls: 1 }, [4, 4, 1, 2, 2], 0, true)).toEqual([4, 4, 2, 2]);
    expect(heldBy({ savedRolls: 0 }, [4, 4, 1, 2, 2], 0, true)).toMatchObject({ type: 'score' });
  });

  test('it keeps them when a row gives 15 points', () => {
    const card = cardWith({ chance: 20 });
    expect(heldBy({ card, savedRolls: 9 }, [3, 3, 3, 4, 1], 0, true)).toEqual([3, 3, 3, 4]);
    expect(heldBy({ card, savedRolls: 9 }, [3, 3, 3, 5, 1], 0, true)).toEqual(
      score('threeOfAKind'),
    );
  });
});

describe('easy is never absurd', () => {
  const random = seeded(5);
  /** Any rows may be filled, and the Yahtzee row with 0 or 50. */
  const cards = Array.from({ length: 60 }, () => {
    const points = (row: Row) => (row === 'yahtzee' && random() < 0.5 ? 50 : 0);
    const filled = ROWS.filter(() => random() < 0.5).slice(1);
    return cardWith(Object.fromEntries(filled.map((row) => [row, points(row)])));
  });

  const COMPLETE: readonly Row[] = ['yahtzee', 'largeStraight', 'smallStraight', 'fullHouse'];

  test('with any dice on any card it', () => {
    for (const card of cards) {
      for (let set = 0; set < FULL_SETS; set++) {
        const dice = diceOf(set);
        const options = choices(card, dice);
        for (const rollsLeft of [0, 1, 2]) {
          const action = easy(gameAt({ players: [{ card }], dice, rollsLeft }));
          const chosen = options.find((each) => action.type === 'score' && each.row === action.row);
          const message = JSON.stringify({ card, dice, rollsLeft, action });
          // never rolls a Yahtzee, a straight or a full house away,
          const isComplete = options.some(
            ({ row, points }) => points > 0 && COMPLETE.includes(row),
          );
          const isYahtzee = new Set(dice).size === 1;
          const counts = options.some((each) => each.points > 0 || each.extraYahtzee);
          if (isComplete || (isYahtzee && counts)) expect(chosen, message).toBeDefined();
          if (!chosen) continue;
          // never takes 0 points when there are some,
          if (options.some(({ points }) => points > 0)) {
            expect(chosen.points, message).toBeGreaterThan(0);
          }
          // and never gives up the Yahtzee row while another one will do.
          const givesUpYahtzee = chosen.row === 'yahtzee' && chosen.points === 0;
          if (options.length > 1) expect(givesUpYahtzee, message).toBe(false);
        }
      }
    }
  });
});

describe.each([false, true])('in 500 games of easy, with saved rolls %s', (withSavedRolls) => {
  const turns = turnsOf('easy', { games: 500, withSavedRolls });
  const share = (found: typeof turns) => found.length / turns.length;

  test('no turn ends early with less than a full house', () => {
    const early = turns.filter(({ rollsLeft, points }) => rollsLeft > 0 && points < 20);
    // Five equal dice that fit nowhere cannot get better.
    expect(early.filter(({ rolled }) => new Set(rolled.at(-1)).size > 1)).toEqual([]);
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

test.each(ROWS)('with only %s left, easy gets at least half of what is possible', (row) => {
  const card = fullCardExcept({ [row]: null });
  const start = startGame({ players: 1, withSavedRolls: false });
  const rollDie = seededDie(3);
  let points = 0;
  for (let i = 0; i < 2000; i++) {
    const end = finishTurn('easy', { ...start, players: [{ card, savedRolls: 0 }] }, rollDie).state;
    points += totals((end.players[0] as Player).card).total - totals(card).total;
  }
  const possible = exactAnswers(false).restOfGame({ card, savedRolls: 0 });
  expect(points / 2000).toBeGreaterThan(possible / 2);
});
