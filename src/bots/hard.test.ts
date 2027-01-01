import { describe, expect, test } from 'vitest';
import type { GameState, Player } from '../game/index.ts';
import { ROWS } from '../game/index.ts';
import { cardWith, fullCardExcept, gameAt, seeded } from '../game/testing.ts';
import { diceOf, FULL_SETS } from './dice-sets.ts';
import { hard, hardOutlook } from './hard.ts';
import { positionOf } from './look-ahead.ts';
import { medium } from './medium.ts';
import { LOWER_HALVES, UPPER_HALVES } from './table-shape.ts';
import { exactAnswers } from './testing.ts';

const score = (row: string) => ({ type: 'score', row });
const diceHeld = (state: GameState) => {
  const action = hard(state);
  return action.type === 'hold' ? state.turn?.dice?.filter((_, i) => action.held[i]) : action;
};

describe('hard plans for the whole game', () => {
  test('it takes fewer points now for the upper bonus later', () => {
    const card = fullCardExcept({
      ...{ ones: 3, twos: 6, fours: 12, fives: 15 },
      ...{ threes: null, sixes: null, chance: null },
    });
    const state = gameAt({ players: [{ card }], dice: [6, 6, 6, 5, 4], rollsLeft: 0 });
    expect(hard(state)).toEqual(score('sixes'));
    expect(medium(state)).toEqual(score('chance'));
  });

  test('it goes for another Yahtzee only when that gives 100 points', () => {
    const withYahtzee = (yahtzee: number) =>
      gameAt({
        players: [{ card: cardWith({ chance: 20, sixes: 18, yahtzee }) }],
        dice: [5, 6, 6, 6, 6],
        rollsLeft: 1,
      });
    expect(diceHeld(withYahtzee(50))).toEqual([6, 6, 6, 6]);
    expect(hard(withYahtzee(0))).toEqual(score('fourOfAKind'));
  });

  test('it stops early to save rolls, and only when they can be saved', () => {
    const start = (withSavedRolls: boolean) =>
      gameAt({ players: [{ card: cardWith({}) }], dice: [3, 3, 3, 5, 6], withSavedRolls });
    expect(hard(start(true))).toEqual(score('threeOfAKind'));
    expect(diceHeld(start(false))).toEqual([3, 3, 3]);
  });

  test('it has another plan for a game with saved rolls', () => {
    const start = (withSavedRolls: boolean) =>
      gameAt({ players: [{}], dice: [4, 4, 4, 5, 3], rollsLeft: 0, withSavedRolls });
    expect(hard(start(false))).toEqual(score('fours'));
    expect(hard(start(true))).toEqual(score('threeOfAKind'));
  });

  test('it uses a saved roll when that is worth more than keeping it', () => {
    const withSaved = (savedRolls: number) =>
      gameAt({
        players: [{ card: cardWith({ ones: 3, chance: 20 }), savedRolls }],
        dice: [5, 5, 5, 5, 2],
        rollsLeft: 0,
        withSavedRolls: true,
      });
    expect(diceHeld(withSaved(2))).toEqual([5, 5, 5, 5]);
    expect(hard(withSaved(0))).toMatchObject({ type: 'score' });
  });
});

describe('hard in the last turn', { timeout: 30_000 }, () => {
  test.each([false, true])('finds the best action there is, with saved rolls %s', (withSaved) => {
    const exact = exactAnswers(withSaved);
    const random = seeded(1);
    const below = (end: number) => Math.floor(random() * end);
    for (let i = 0; i < 300; i++) {
      const row = ROWS[i % ROWS.length] as (typeof ROWS)[number];
      const yahtzee = row === 'yahtzee' ? null : 50 * below(2);
      const filled = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 12, yahtzee };
      const player: Player = {
        card: fullCardExcept({ ...filled, [row]: null }),
        savedRolls: withSaved ? below(5) : 0,
      };
      const dice = diceOf(below(FULL_SETS));
      const rollsLeft = below(3);
      const action = hard(
        gameAt({ players: [player], dice, rollsLeft, withSavedRolls: withSaved }),
      );
      const held = action.type === 'hold' ? dice.filter((_, place) => action.held[place]) : [];
      const value =
        action.type === 'score'
          ? exact.stopping(player, dice.join(''), rollsLeft)
          : exact.afterHolding(player, held.join(''), rollsLeft);
      expect(value).toBeCloseTo(exact.withDice(player, dice.join(''), rollsLeft), 8);
    }
  });
});

describe('the table', { timeout: 30_000 }, () => {
  /** In points. Only a few positions are this far off. */
  const CLOSE = 8;

  test.each([false, true])('is close to the exact answers, with saved rolls %s', (withSaved) => {
    const exact = exactAnswers(withSaved);
    const outlook = hardOutlook(withSaved);
    const nearBonus = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 12 };
    const withoutBonus = { ones: 1, twos: 2, threes: 6, fours: 8, fives: 15, sixes: 12 };
    for (const row of ROWS) {
      for (const upper of withSaved ? [nearBonus] : [nearBonus, withoutBonus]) {
        const card = fullCardExcept({ ...upper, yahtzee: 50, [row]: null });
        for (const savedRolls of withSaved ? [0, 1, 3, 8, 16, 24] : [0]) {
          const value = outlook(positionOf(card), savedRolls)[savedRolls] as number;
          const error = Math.abs(value - exact.restOfGame({ card, savedRolls }));
          expect(error, `${row} with ${savedRolls} saved rolls`).toBeLessThan(CLOSE);
        }
      }
    }
  });

  test('more saved rolls are never worth less, up to the 24 that a player can have', () => {
    const outlook = hardOutlook(true);
    for (const lower of LOWER_HALVES) {
      for (const upper of UPPER_HALVES) {
        const filled = lower.filled | upper.filled;
        const rows = ROWS.filter((_, i) => filled & (1 << i)).length;
        if (rows === 0 || rows === ROWS.length) continue;
        const values = Array.from(outlook({ ...lower, ...upper, filled }, 2 * rows));
        if (values.some((value, saved) => !(value >= (values[saved - 1] ?? 0)))) {
          expect({ filled, values }).toBe('never falling');
        }
      }
    }
  });
});
