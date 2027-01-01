import { describe, expect, test } from 'vitest';
import type { Dice, Held, Turn } from '../game/index.ts';
import { holdOrRoll } from './hold.ts';

const turnWith = (dice: Dice, held: Held): Turn => ({ seat: 0, rollsLeft: 1, dice, held });
const NOTHING: Held = [false, false, false, false, false];
const TWO_SIXES = [0, 0, 0, 0, 0, 2];

describe('holding dice', () => {
  test('of three equal dice, the one that is held stays held', () => {
    const turn = turnWith([6, 6, 6, 1, 2], [false, false, true, false, false]);
    expect(holdOrRoll(turn, TWO_SIXES)).toEqual({
      type: 'hold',
      held: [true, false, true, false, false],
    });
  });

  test('dice that are not wanted are let go', () => {
    const turn = turnWith([6, 1, 6, 1, 2], [true, true, false, false, true]);
    expect(holdOrRoll(turn, TWO_SIXES)).toEqual({
      type: 'hold',
      held: [true, false, true, false, false],
    });
  });

  test('when the right dice are held, it rolls', () => {
    const held: Held = [false, true, true, false, false];
    expect(holdOrRoll(turnWith([6, 6, 6, 1, 2], held), TWO_SIXES)).toEqual({ type: 'roll' });
    expect(holdOrRoll(turnWith([1, 2, 3, 4, 6], NOTHING), [0, 0, 0, 0, 0, 0])).toEqual({
      type: 'roll',
    });
  });
});
