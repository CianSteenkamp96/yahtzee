import { describe, expect, test } from 'vitest';
import type { Action, Dice } from '../../game/index.ts';
import type { Seat, Step } from '../../session/index.ts';
import { dot, people, player, viewOf } from './testing.ts';
import {
  bonusOf,
  calledOf,
  fullNameOf,
  nameOf,
  saysEnd,
  saysScore,
  saysStep,
  saysTurn,
  shortNameOf,
} from './words.ts';

const ROLL: Action = { type: 'roll' };
const YOU_AND_DOT = [...people(1), dot];
type Made = Parameters<typeof viewOf>[0];

function step(action: Action, before: Made, after: Made): Step {
  const state = viewOf(before).state;
  return { seat: state.turn?.seat ?? 0, action, before: state, after: viewOf(after).state };
}
const rolled = (seats: readonly Seat[], dice: Dice, more: Made = {}) =>
  step(ROLL, { seats, ...more }, { seats, dice, ...more });

describe('a screen reader hears', () => {
  test('the dice and how many rolls are left', () => {
    const roll = rolled(people(1), [5, 5, 2, 5, 3]);
    expect(saysStep(roll, people(1), false)).toBe('5, 5, 2, 5, 3. 2 rolls left');
  });

  test.each([
    [1, '1 roll left'],
    [0, 'No rolls left'],
  ])('%i as "%s"', (rollsLeft, words) => {
    const roll = rolled(people(1), [5, 5, 2, 5, 3], { rollsLeft });
    expect(saysStep(roll, people(1), false)).toContain(words);
  });

  test('that it is a Yahtzee', () => {
    const roll = rolled(people(1), [5, 5, 5, 5, 5]);
    expect(saysStep(roll, people(1), false)).toBe('5, 5, 5, 5, 5. Yahtzee! 2 rolls left');
  });

  test('what a bot does, but only its scores when it hurries', () => {
    const seats = [dot, ...people(1)];
    const dice: Dice = [5, 5, 2, 5, 3];
    const held = [true, true, false, true, false] as const;
    const roll = rolled(seats, dice);
    const hold = step({ type: 'hold', held }, { seats, dice }, { seats, dice, held });
    expect(saysStep(roll, seats, false)).toBe('Bot Dot rolled 5, 5, 2, 5, 3');
    expect(saysStep(hold, seats, false)).toBe('Bot Dot holds 5, 5, 5');
    expect(saysStep(roll, seats, true)).toBeNull();
    expect(saysStep(hold, seats, true)).toBeNull();
    const players = [player({ fives: 15 }), player()];
    const score = step(
      { type: 'score', row: 'fives' },
      { seats, dice },
      { seats, players, seat: 1 },
    );
    expect(saysStep(score, seats, true)).toBe('Bot Dot scored 15 in Fives. Your turn');
  });

  test('nothing about dice that they hold themselves', () => {
    const held = [true, false, false, false, false] as const;
    const hold = step({ type: 'hold', held }, {}, { dice: [1, 2, 3, 4, 5], held });
    expect(saysStep(hold, people(1), false)).toBeNull();
  });

  test('whom to pass the phone to', () => {
    const seats = people(2);
    const players = [player({ yahtzee: 50, fives: 25 }, 1), player()];
    const score = step(
      { type: 'score', row: 'fives' },
      { seats, dice: [5, 5, 5, 5, 5], players: [player({ yahtzee: 50 }), player()] },
      { seats, players, seat: 1 },
    );
    expect(saysStep(score, seats, false)).toBe(
      'Player 1 scored 25 + 100 in Fives. Pass the phone to Player 2',
    );
  });
});

describe('the end', () => {
  const end = (seats: readonly Seat[], points: number[], winning: number[]) => {
    const players = points.map((chance) => player({ chance }));
    return saysEnd(seats, viewOf({ seats, players, seat: null }).state, winning);
  };

  test('alone there is nobody to beat', () => {
    expect(end(people(1), [23], [0])).toEqual({ big: '23', small: 'points' });
  });
  test('you win, or a bot does', () => {
    expect(end(YOU_AND_DOT, [23, 20], [0])).toEqual({
      big: 'You win',
      small: '23 points, 3 ahead',
    });
    expect(end(YOU_AND_DOT, [20, 23], [1]).big).toBe('Bot Dot wins');
  });
  test('the same highest total is a shared win', () => {
    const small = 'Player 1, Player 2 and Player 3, 20 points';
    expect(end(people(3), [20, 20, 20], [0, 1, 2])).toEqual({ big: 'Shared win', small });
    expect(end(YOU_AND_DOT, [20, 20], [0, 1]).small).toBe('You and Bot Dot, 20 points');
  });
});

test('the upper bonus shows how far it is, and then its points', () => {
  expect(bonusOf(player({ sixes: 24, fives: 20, fours: 12, threes: 6 }).card).text).toBe('62 / 63');
  const card = player({ sixes: 24, fives: 20, fours: 12, threes: 6, ones: 1 }).card;
  expect(bonusOf(card)).toMatchObject({ text: '35', earned: true });
});

test('a bot is called a bot in every sentence, also when it was given the name of a person', () => {
  const seats: Seat[] = [{ kind: 'bot', name: 'Anna', level: 'easy' }, ...people(2)];
  const players = [player({ chance: 30 }), player({ chance: 20 }), player()];
  const score = { seat: 0, row: 'chance', points: 30, extra: 0 } as const;
  const before = { seats, dice: [6, 6, 6, 6, 6] } as const;
  const scored = step({ type: 'score', row: 'chance' }, before, { seats, players, seat: 1 });
  const over = viewOf({ seats, players, seat: null }).state;
  const said = [
    fullNameOf(seats, 0),
    saysScore(seats, score),
    saysTurn(seats, viewOf({ seats }).state),
    saysStep(rolled(seats, [1, 2, 3, 4, 6]), seats, false),
    saysStep(scored, seats, false),
    saysEnd(seats, over, [0]).big,
    saysEnd(seats, over, [0, 1]).small,
  ];
  for (const text of said) expect(text).toMatch(/Bot Anna|Anna, easy bot/);
});

test('where there is little room six names still differ', () => {
  const names = ['Christina', 'Christopher', 'Player 3', 'Wim', 'Robin', 'Maximiliaan'];
  const seats = names.map((name): Seat => ({ kind: 'person', name }));
  const short = seats.map((_, seat) => shortNameOf(seats, seat));
  expect(short).toEqual(['Chr1', 'Chr2', 'P3', 'Wim', 'Robin', 'Maxi…']);
});

test('the only person has the name that was typed, and sentences say "You"', () => {
  const seats: Seat[] = [{ kind: 'person', name: 'Anna' }, dot];
  expect([nameOf(seats, 0), calledOf(seats, 0)]).toEqual(['Anna', 'You']);
  expect(saysTurn(seats, viewOf({ seats }).state)).toBe('Your turn');
  expect(nameOf([{ kind: 'person', name: 'Player 1' }, dot], 0)).toBe('You');
});
