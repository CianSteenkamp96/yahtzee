import { describe, expect, test } from 'vitest';
import type { GameState, Player, Scorecard } from './index.ts';
import { readGame, startGame } from './index.ts';
import { cardWith, fullCardExcept, gameAt } from './testing.ts';

const NONE = [false, false, false, false, false] as const;
const dice = [1, 2, 3, 4, 6] as const;
const withCard = (card: Scorecard) => gameAt({ players: [{ card }], dice });
const withTurn = (turn: object) => {
  const game = gameAt({ players: [{}], dice });
  return { ...game, turn: { ...game.turn, ...turn } };
};
const withSaved = (savedRolls: unknown, withSavedRolls = true) => ({
  ...gameAt({ players: [{}], dice, withSavedRolls }),
  players: [{ card: cardWith({ ones: 1, twos: 2 }), savedRolls }],
});
const atSeat = (seat: number, ...cards: Scorecard[]) => ({
  ...gameAt({ players: cards.map((card) => ({ card })), dice }),
  turn: { seat, rollsLeft: 3, dice: null, held: NONE },
});
const over = (...cards: Scorecard[]): GameState => ({
  ...gameAt({ players: cards.map((card) => ({ card })), dice }),
  turn: null,
});
const players = (count: number): Player[] =>
  Array.from({ length: count }, () => ({ card: cardWith({}), savedRolls: 0 }));

const one = cardWith({ ones: 1 });
const none = cardWith({});

describe('a saved game', () => {
  test.each<[string, unknown]>([
    ['a new game', startGame({ players: 6, withSavedRolls: true })],
    ['the last regular roll', withTurn({ rollsLeft: 0 })],
    ['all dice held', withTurn({ held: [true, true, true, true, true] })],
    ['a later seat, after the others had their turn', atSeat(1, one, none, none)],
    ['the first seat, when all had their turn', atSeat(0, one, one)],
    ['the last turn', atSeat(1, fullCardExcept({}), fullCardExcept({ ones: null }))],
    ['a finished game', over(fullCardExcept({}), fullCardExcept({}))],
    ['the highest upper row', withCard(cardWith({ sixes: 30 }))],
    ['the lowest sums', withCard(cardWith({ threeOfAKind: 5, fourOfAKind: 5, chance: 5 }))],
    ['the highest sums', withCard(cardWith({ threeOfAKind: 30, fourOfAKind: 30, chance: 30 }))],
    ['zeros', withCard(fullCardExcept({ ones: null, chance: 5 }))],
    ['as many extra Yahtzees as rows after it', withCard(cardWith({ yahtzee: 50, ones: 5 }, 1))],
    ['as many saved rolls as possible', withSaved(4)],
  ])('is read back: %s', (_, game) => {
    expect(readGame(JSON.parse(JSON.stringify(game)))).toEqual({ ok: true, state: game });
  });

  test.each<[string, unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['text', 'game'],
    ['a list', []],
    ['an empty object', {}],
    ['no version', { ...startGame({ players: 1, withSavedRolls: false }), version: undefined }],
    ['version 0', { ...startGame({ players: 1, withSavedRolls: false }), version: 0 }],
    ['version "2"', { ...startGame({ players: 1, withSavedRolls: false }), version: '2' }],
    ['no option', { ...withTurn({}), withSavedRolls: undefined }],
    ['no players', { ...withTurn({}), players: [] }],
    ['a finished game without players', { ...over(fullCardExcept({})), players: [] }],
    ['7 players', { ...withTurn({}), players: players(7) }],
    ['players that are no list', { ...withTurn({}), players: { length: 1 } }],
    ['an empty player', { ...withTurn({}), players: [null] }],
    ['a player without a card', { ...withTurn({}), players: [{ savedRolls: 0 }] }],
    ['a card without rows', { ...withTurn({}), players: [{ card: {}, savedRolls: 0 }] }],
    ['a missing row', withCard({ rows: { ones: 1 } as never, extraYahtzees: 0 })],
    ['a missing turn', { ...withTurn({}), turn: undefined }],
    ['a seat that is not there', withTurn({ seat: 1 })],
    ['a seat after the last one', atSeat(1, one)],
    ['a seat below 0', withTurn({ seat: -1 })],
    ['half a seat', withTurn({ seat: 0.5 })],
    ['4 rolls left', withTurn({ rollsLeft: 4, dice: null })],
    ['fewer than 0 rolls left', withTurn({ rollsLeft: -1 })],
    ['half a roll left', withTurn({ rollsLeft: 1.5 })],
    ['dice before the first roll', withTurn({ rollsLeft: 3 })],
    ['no dice after the first roll', withTurn({ dice: null })],
    ['four dice', withTurn({ dice: [1, 2, 3, 4] })],
    ['a die with 7', withTurn({ dice: [1, 2, 3, 4, 7] })],
    ['a die with 0', withTurn({ dice: [1, 2, 3, 4, 0] })],
    [
      'held before the first roll',
      withTurn({ rollsLeft: 3, dice: null, held: [true, ...NONE.slice(1)] }),
    ],
    ['nothing about what is held', withTurn({ held: undefined })],
    ['held with a number', withTurn({ held: [1, 0, 0, 0, 0] })],
    ['a seat that had a turn too many', atSeat(0, one, none)],
    ['a seat that missed a turn', atSeat(1, none, none)],
    ['a later seat that is ahead', atSeat(1, one, none, one)],
    ['a turn when every card is full', { ...over(fullCardExcept({})), turn: withTurn({}).turn }],
    ['no turn while a row is empty', over(fullCardExcept({ chance: null }))],
    ['an upper row that does not add up', withCard(cardWith({ fours: 10 }))],
    ['six of a number', withCard(cardWith({ fours: 24 }))],
    ['points below 0', withCard(cardWith({ ones: -1 }))],
    ['points as text', withCard(cardWith({ ones: '1' as never }))],
    ['three of a kind for 4', withCard(cardWith({ threeOfAKind: 4 }))],
    ['four of a kind for 31', withCard(cardWith({ fourOfAKind: 31 }))],
    ['a chance of 0', withCard(cardWith({ chance: 0 }))],
    ['a chance of 31', withCard(cardWith({ chance: 31 }))],
    ['a chance of 10.5', withCard(cardWith({ chance: 10.5 }))],
    ['a full house for 20', withCard(cardWith({ fullHouse: 20 }))],
    ['a small straight for 25', withCard(cardWith({ smallStraight: 25 }))],
    ['a large straight for 30', withCard(cardWith({ largeStraight: 30 }))],
    ['a Yahtzee for 100', withCard(cardWith({ yahtzee: 100 }))],
    ['an extra Yahtzee without a Yahtzee', withCard(cardWith({ ones: 5, twos: 10 }, 1))],
    ['an extra Yahtzee after a 0', withCard(cardWith({ yahtzee: 0, ones: 5 }, 1))],
    ['more extra Yahtzees than rows', withCard(cardWith({ yahtzee: 50, ones: 5 }, 2))],
    ['fewer than 0 extra Yahtzees', withCard(cardWith({ yahtzee: 50 }, -1))],
    ['half an extra Yahtzee', withCard(cardWith({ yahtzee: 50, ones: 5 }, 0.5))],
    ['more saved rolls than possible', withSaved(5)],
    ['fewer than 0 saved rolls', withSaved(-1)],
    ['half a saved roll', withSaved(0.5)],
    ['saved rolls with the option off', withSaved(1, false)],
  ])('is broken: %s', (_, game) => {
    expect(readGame(game)).toEqual({ ok: false, reason: 'broken' });
  });

  test('from a newer version is recognised, whatever else is in it', () => {
    expect(readGame({ version: 2 })).toEqual({ ok: false, reason: 'newer' });
    expect(readGame({ ...withTurn({}), version: 9 })).toEqual({ ok: false, reason: 'newer' });
  });
});
