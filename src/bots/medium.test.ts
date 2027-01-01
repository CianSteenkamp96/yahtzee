import { describe, expect, test } from 'vitest';
import type { Dice } from '../game/index.ts';
import { type cardWith, fullCardExcept, gameAt } from '../game/testing.ts';
import { medium } from './medium.ts';

const score = (row: string) => ({ type: 'score', row });
/** A card with these dice and no regular rolls left. */
const withSaved = (card: ReturnType<typeof cardWith>, savedRolls: number) =>
  gameAt({
    players: [{ card, savedRolls }],
    dice: [6, 6, 4, 3, 3],
    rollsLeft: 0,
    withSavedRolls: true,
  });

describe('medium looks at the current turn', () => {
  test('it takes the row with the most points', () => {
    const state = gameAt({ players: [{}], dice: [6, 6, 6, 5, 4], rollsLeft: 0 });
    expect(medium(state)).toEqual(score('threeOfAKind'));
  });

  test('it keeps what is good already, also with two rolls left', () => {
    const state = gameAt({ players: [{}], dice: [2, 2, 3, 3, 3] });
    expect(medium(state)).toEqual(score('fullHouse'));
  });

  test('it rolls for a large straight when it has the small one', () => {
    const card = fullCardExcept({ largeStraight: null, ones: null });
    const state = gameAt({ players: [{ card }], dice: [1, 2, 3, 4, 4] });
    expect(medium(state)).toEqual({ type: 'hold', held: [true, true, true, true, false] });
  });

  test('without points it crosses out the row that usually gives the least', () => {
    const card = fullCardExcept({ ones: null, sixes: null, yahtzee: null });
    const dice: Dice = [2, 3, 4, 5, 3];
    expect(medium(gameAt({ players: [{ card }], dice, rollsLeft: 0 }))).toEqual(score('ones'));
  });
});

describe('medium with saved rolls', () => {
  test('it keeps them when one more roll would gain little', () => {
    expect(medium(withSaved(fullCardExcept({ chance: null, ones: null }), 1))).toEqual(
      score('chance'),
    );
  });

  test('in the last turn they are worth nothing, so it uses them', () => {
    expect(medium(withSaved(fullCardExcept({ chance: null }), 1))).toMatchObject({ type: 'hold' });
  });

  test('it stops early only when the rolls can be saved', () => {
    const start = (withSavedRolls: boolean) =>
      medium(gameAt({ players: [{}], dice: [1, 2, 3, 4, 6], withSavedRolls }));
    expect(start(true)).toEqual(score('smallStraight'));
    expect(start(false)).toMatchObject({ type: 'hold' });
  });
});
