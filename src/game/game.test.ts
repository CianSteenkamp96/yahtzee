import { describe, expect, test } from 'vitest';
import type { Action, GameState, Held } from './index.ts';
import { nextRoll, play, ROWS, startGame, winners } from './index.ts';
import { cardWith, done, fallsAs, frozen, fullCardExcept, gameAt, noRoll } from './testing.ts';

const ROLL: Action = { type: 'roll' };
const NONE: Held = [false, false, false, false, false];
const ALL: Held = [true, true, true, true, true];
const hold = (...held: Held): Action => ({ type: 'hold', held });
const score = (row: (typeof ROWS)[number]): Action => ({ type: 'score', row });
const newGame = (players = 2, withSavedRolls = false) => startGame({ players, withSavedRolls });

/** Expects a refusal for this reason, without a roll and without any change. */
function refused(state: GameState, action: unknown, reason: string) {
  expect(play(frozen(state), action as Action, noRoll)).toEqual({ ok: false, reason });
}

describe('starting a game', () => {
  test.each([1, 2, 6])('with %i players, the first one begins with 3 rolls', (players) => {
    const game = newGame(players);
    expect(game.players).toEqual(Array(players).fill({ card: cardWith({}), savedRolls: 0 }));
    expect(game.turn).toEqual({ seat: 0, rollsLeft: 3, dice: null, held: NONE });
    expect(game.version).toBe(1);
  });

  test.each([0, 7, -1, 2.5, Number.NaN])('not with %d players', (players) => {
    expect(() => newGame(players)).toThrow(RangeError);
  });
});

describe('a turn', () => {
  test('the first roll rolls all five dice and cannot be skipped', () => {
    const game = newGame();
    refused(game, hold(true, false, false, false, false), 'roll-first');
    refused(game, score('chance'), 'roll-first');
    const { turn } = done(game, ROLL, fallsAs(1, 2, 3, 4, 5));
    expect(turn).toEqual({ seat: 0, rollsLeft: 2, dice: [1, 2, 3, 4, 5], held: NONE });
  });

  test('the next roll rolls only the dice that are not held, and they stay held', () => {
    let game = done(newGame(), ROLL, fallsAs(6, 2, 6, 4, 5));
    game = done(game, hold(true, false, true, false, false));
    game = done(game, ROLL, fallsAs(1, 6, 3));
    expect(game.turn).toMatchObject({
      dice: [6, 1, 6, 6, 3],
      held: [true, false, true, false, false],
      rollsLeft: 1,
    });
  });

  test('a die may be let go again, and then it rolls', () => {
    let game = done(newGame(), ROLL, fallsAs(6, 6, 6, 4, 5));
    game = done(game, hold(true, true, true, false, false));
    game = done(game, ROLL, fallsAs(1, 1));
    game = done(game, hold(false, false, false, true, true));
    game = done(game, ROLL, fallsAs(1, 1, 2));
    expect(game.turn?.dice).toEqual([1, 1, 2, 1, 1]);
  });

  test('with all five held there is nothing to roll', () => {
    const game = done(done(newGame(), ROLL, fallsAs(1, 2, 3, 4, 5)), hold(...ALL));
    refused(game, ROLL, 'all-held');
    expect(nextRoll(game)).toBeNull();
    expect(nextRoll(done(game, hold(...NONE)))).toBe('regular');
  });

  test('there are 3 regular rolls', () => {
    let game = newGame();
    for (const left of [2, 1, 0]) {
      expect(nextRoll(game)).toBe('regular');
      game = done(game, ROLL, fallsAs(1, 2, 3, 4, 5));
      expect(game.turn?.rollsLeft).toBe(left);
    }
    expect(nextRoll(game)).toBeNull();
    refused(game, ROLL, 'no-rolls-left');
  });

  test.each([1, 2, 3])('a player may stop after roll %i', (rolls) => {
    let game = newGame();
    for (let roll = 0; roll < rolls; roll++) game = done(game, ROLL, fallsAs(1, 1, 3, 4, 4));
    game = done(game, score('fours'));
    expect(game.players[0]?.card).toEqual(cardWith({ fours: 8 }));
    expect(game.players[1]?.card).toEqual(cardWith({}));
  });

  test('choosing a row ends the turn: the next player starts with 3 rolls and nothing held', () => {
    let game = done(newGame(), ROLL, fallsAs(1, 2, 3, 4, 5));
    game = done(done(game, hold(...ALL)), score('chance'));
    expect(game.turn).toEqual({ seat: 1, rollsLeft: 3, dice: null, held: NONE });
    expect(nextRoll(game)).toBe('regular');
  });

  test('a row may be filled with 0', () => {
    const game = done(newGame(1), ROLL, fallsAs(1, 2, 2, 4, 6));
    expect(done(game, score('yahtzee')).players[0]?.card).toEqual(cardWith({ yahtzee: 0 }));
  });

  test('a filled row never changes', () => {
    const game = gameAt({ players: [{ card: cardWith({ sixes: 6 }) }], dice: [6, 6, 6, 6, 1] });
    refused(game, score('sixes'), 'row-filled');
  });

  test('a row that the joker rule forbids is refused', () => {
    const game = gameAt({ players: [{ card: cardWith({ yahtzee: 50 }) }], dice: [6, 6, 6, 6, 6] });
    refused(game, score('chance'), 'joker-rule');
    refused(game, score('yahtzee'), 'row-filled');
    expect(done(game, score('sixes')).players[0]?.card).toEqual(
      cardWith({ yahtzee: 50, sixes: 30 }, 1),
    );
  });

  test('an extra Yahtzee that is rolled again does not count', () => {
    let game = gameAt({ players: [{ card: cardWith({ yahtzee: 50 }) }], dice: [6, 6, 6, 6, 6] });
    game = done(done(game, ROLL, fallsAs(1, 2, 3, 4, 6)), score('chance'));
    expect(game.players[0]?.card.extraYahtzees).toBe(0);
  });
});

describe('actions that do not exist', () => {
  const game = done(newGame(), ROLL, fallsAs(1, 2, 3, 4, 5));

  test.each([
    null,
    undefined,
    { type: 'cheat' },
    {},
    { type: 'score' },
    { type: 'score', row: 'sevens' },
    { type: 'score', row: 'toString' },
    { type: 'score', row: '__proto__' },
    { type: 'hold' },
    { type: 'hold', held: [true, true, true, true] },
    { type: 'hold', held: [true, true, true, true, true, true] },
    { type: 'hold', held: [1, 0, 0, 0, 0] },
    { type: 'hold', held: 'abcde' },
    { type: 'hold', held: new Array(5) },
  ])('%j is refused', (action) => {
    refused(game, action, 'invalid');
  });

  test('the game keeps its own copy of what is held', () => {
    const held: [boolean, boolean, boolean, boolean, boolean] = [true, false, false, false, false];
    const next = done(game, { type: 'hold', held });
    held[1] = true;
    expect(next.turn?.held).toEqual([true, false, false, false, false]);
  });

  test('a die that is not 1 to 6 is an error in the caller', () => {
    expect(() => play(newGame(), ROLL, fallsAs(1, 2, 3, 4, 7))).toThrow(RangeError);
    expect(() => play(newGame(), ROLL, fallsAs(1, 2, 3, 4, 0))).toThrow(RangeError);
  });
});

describe('the end', () => {
  test('everyone takes one turn in each of 13 rounds, in seat order', () => {
    let game = newGame(3);
    const seats: number[] = [];
    while (game.turn) {
      const { seat } = game.turn;
      const row = ROWS[Math.floor(seats.length / 3)];
      if (!row) throw new Error('The game went on after 13 rounds');
      seats.push(seat);
      expect(winners(game)).toEqual([]);
      game = done(done(game, ROLL, fallsAs(1, 2, 3, 4, 6)), score(row));
    }
    expect(seats).toEqual(Array(13).fill([0, 1, 2]).flat());
    for (const action of [ROLL, hold(...NONE), score('ones')]) refused(game, action, 'game-over');
    expect(nextRoll(game)).toBeNull();
  });

  /** The result when these cards are full except for Chance, and everyone scores 20 there. */
  const finish = (...rows: Parameters<typeof fullCardExcept>[0][]) => {
    let game = gameAt({
      players: rows.map((given) => ({ card: fullCardExcept({ ...given, chance: null }) })),
      dice: [2, 3, 4, 5, 6],
    });
    for (const _ of rows) {
      if (!game.turn?.dice) game = done(game, ROLL, fallsAs(2, 3, 4, 5, 6));
      game = done(game, score('chance'));
    }
    return winners(game);
  };

  test('the highest total wins', () => {
    expect(finish({ ones: 1 }, { ones: 3 }, { ones: 2 })).toEqual([1]);
    expect(finish({ sixes: 24 }, { fullHouse: 25 })).toEqual([1]);
  });

  test('the upper bonus counts for who wins', () => {
    const bonus = { threes: 9, fours: 12, fives: 20, sixes: 24 };
    expect(finish({ yahtzee: 50, largeStraight: 40 }, bonus)).toEqual([1]);
  });

  test('with the same highest total, those players all win', () => {
    expect(finish({ ones: 3 }, { ones: 2 }, { threes: 3 })).toEqual([0, 2]);
  });

  test('a game alone ends too', () => {
    expect(finish({})).toEqual([0]);
  });
});

describe('saved rolls', () => {
  const dice = [1, 2, 3, 4, 6] as const;

  test('are off by default: nothing is saved', () => {
    const game = done(done(newGame(1), ROLL, fallsAs(...dice)), score('ones'));
    expect(game.players[0]?.savedRolls).toBe(0);
  });

  test.each([2, 1, 0])('%i regular rolls that are not used are added', (rollsLeft) => {
    const game = gameAt({ players: [{ savedRolls: 4 }], dice, rollsLeft, withSavedRolls: true });
    expect(done(game, score('ones')).players[0]?.savedRolls).toBe(4 + rollsLeft);
  });

  test('are used only when the regular rolls are gone, one at a time', () => {
    let game = gameAt({
      players: [{ savedRolls: 2 }],
      dice,
      rollsLeft: 1,
      withSavedRolls: true,
    });
    const steps = [];
    while (nextRoll(game)) {
      const uses = nextRoll(game);
      game = done(game, ROLL, fallsAs(...dice));
      steps.push([uses, game.turn?.rollsLeft, game.players[0]?.savedRolls]);
    }
    expect(steps).toEqual([
      ['regular', 0, 2],
      ['saved', 0, 1],
      ['saved', 0, 0],
    ]);
    refused(game, ROLL, 'no-rolls-left');
  });

  test('are not used when all five dice are held', () => {
    let game = gameAt({ players: [{ savedRolls: 2 }], dice, rollsLeft: 0, withSavedRolls: true });
    game = done(game, hold(...ALL));
    refused(game, ROLL, 'all-held');
  });

  test('stay with their player', () => {
    let game = newGame(2, true);
    game = done(done(game, ROLL, fallsAs(...dice)), score('ones'));
    expect(game.players.map((player) => player.savedRolls)).toEqual([2, 0]);
    for (let roll = 0; roll < 3; roll++) game = done(game, ROLL, fallsAs(...dice));
    expect(nextRoll(game)).toBeNull();
    refused(game, ROLL, 'no-rolls-left');
    expect(done(game, score('ones')).players.map((player) => player.savedRolls)).toEqual([2, 0]);
  });
});
