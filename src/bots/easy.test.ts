import { describe, expect, test } from 'vitest';
import type { Dice, Player, Row } from '../game/index.ts';
import { choices, ROWS } from '../game/index.ts';
import { cardWith, fullCardExcept, gameAt, seeded } from '../game/testing.ts';
import { diceOf, FULL_SETS } from './dice-sets.ts';
import { easy } from './easy.ts';

const score = (row: string) => ({ type: 'score', row });

function heldBy(player: Partial<Player>, dice: Dice, rollsLeft = 2, withSavedRolls = false) {
  const action = easy(gameAt({ players: [player], dice, rollsLeft, withSavedRolls }));
  return action.type === 'hold' ? dice.filter((_, place) => action.held[place]) : action;
}

describe('easy goes for what it sees', () => {
  test.each<[string, Dice, number[]]>([
    ['the number it has most of', [2, 2, 2, 1, 6], [2, 2, 2]],
    ['the highest number when all are different', [1, 2, 3, 5, 6], [6]],
    ['two pairs, for a full house', [2, 2, 5, 5, 6], [2, 2, 5, 5]],
    ['four in a row, for a large straight', [1, 2, 3, 4, 4], [1, 2, 3, 4]],
  ])('it holds %s', (_, dice, held) => {
    const card = cardWith({ chance: 20, smallStraight: 30 });
    expect(heldBy({ card }, dice)).toEqual(held);
  });
});

describe('easy makes mistakes that look human', () => {
  test('it settles for 15 points, and never for less while it can roll', () => {
    const card = cardWith({ chance: 20 });
    expect(heldBy({ card }, [3, 3, 3, 5, 1])).toEqual(score('threeOfAKind'));
    expect(heldBy({ card }, [3, 3, 3, 4, 1])).toEqual([3, 3, 3]);
  });

  test('it keeps a high die next to a pair', () => {
    expect(heldBy({ card: cardWith({ chance: 20 }) }, [3, 3, 1, 4, 6])).toEqual([3, 3, 6]);
  });

  test('it overlooks three in a row', () => {
    const card = fullCardExcept({ smallStraight: null, largeStraight: null });
    expect(heldBy({ card }, [2, 3, 4, 6, 6])).toEqual([6, 6]);
  });

  test('it goes for a number whose row is filled', () => {
    const card = fullCardExcept({ ones: null, twos: null });
    expect(heldBy({ card }, [4, 4, 4, 1, 2])).toEqual([4, 4, 4]);
  });

  test('it does not see that the upper bonus is near', () => {
    const upper = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: null };
    const card = fullCardExcept({ ...upper, chance: null });
    const state = gameAt({ players: [{ card }], dice: [6, 6, 6, 5, 4], rollsLeft: 0 });
    expect(easy(state)).toEqual(score('chance'));
  });
});

describe('easy with saved rolls', () => {
  const card = cardWith({ chance: 20 });

  test('it uses them as soon as the regular ones are gone', () => {
    expect(heldBy({ card, savedRolls: 1 }, [3, 3, 3, 4, 1], 0, true)).toEqual([3, 3, 3]);
    expect(heldBy({ card, savedRolls: 0 }, [3, 3, 3, 4, 1], 0, true)).toMatchObject({
      type: 'score',
    });
  });

  test('it keeps them when it has 15 points', () => {
    expect(heldBy({ card, savedRolls: 9 }, [5, 5, 5, 4, 1], 0, true)).toEqual(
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
  const GOOD: readonly Row[] = ['yahtzee', 'largeStraight', 'fullHouse'];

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
          const hasGood = options.some(({ row, points }) => GOOD.includes(row) && points > 0);
          if (hasGood || new Set(dice).size === 1) expect(chosen, message).toBeDefined();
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
