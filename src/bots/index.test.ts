import { describe, expect, test } from 'vitest';
import type { GameState, Held } from '../game/index.ts';
import { ROWS, startGame, winners } from '../game/index.ts';
import { cardWith, frozen, fullCardExcept, gameAt, seeded, seededDie } from '../game/testing.ts';
import { diceOf, FULL_SETS } from './dice-sets.ts';
import { BOT_LEVELS, chooseAction } from './index.ts';
import { finishTurn } from './testing.ts';

const copyOf = (state: GameState): GameState => JSON.parse(JSON.stringify(state));

describe.each(BOT_LEVELS)('%s', (level) => {
  test.each([1, 2, 6])('plays whole games by the rules with %d players', (players) => {
    for (const withSavedRolls of [false, true]) {
      const rollDie = seededDie(players);
      let state = startGame({ players, withSavedRolls });
      while (state.turn) state = finishTurn(level, state, rollDie).state;
      expect(winners(state).length).toBeGreaterThan(0);
    }
  });

  test('knows only the game state', () => {
    const rollDie = seededDie(8);
    let state = startGame({ players: 2, withSavedRolls: true });
    while (state.turn) {
      const action = chooseAction(level, state);
      expect(chooseAction(level, frozen(copyOf(state)))).toEqual(action);
      // The same turn can go on with other dice, and the bot cannot tell.
      expect(finishTurn(level, state, seededDie(9)).actions[0]).toEqual(action);
      expect(finishTurn(level, state, seededDie(10)).actions[0]).toEqual(action);
      state = finishTurn(level, state, rollDie).state;
    }
  });

  test('can take over from a person in the middle of a turn', () => {
    const random = seeded(6);
    const below = (end: number) => Math.floor(random() * end);
    const rollDie = seededDie(7);
    for (let i = 0; i < 1500; i++) {
      const places = [0, 1, 2, 3, 4].sort(() => random() - 0.5);
      const sortedDice = diceOf(below(FULL_SETS));
      const filled = ROWS.filter(() => random() < 0.5).slice(1);
      const state: GameState = gameAt({
        players: [
          {
            card: cardWith(Object.fromEntries(filled.map((row) => [row, 0]))),
            savedRolls: below(4),
          },
          {},
        ],
        dice: places.map((place) => sortedDice[place]) as never,
        rollsLeft: below(3),
        withSavedRolls: true,
      });
      // Every third time all five dice are held.
      const held = places.map(() => i % 3 === 0 || random() < 0.5) as unknown as Held;
      const turn = { ...state.turn, held } as NonNullable<GameState['turn']>;

      const { actions, state: after } = finishTurn(level, { ...state, turn }, rollDie);
      const types = actions.map(({ type }) => type).join(' ');
      expect(types).toMatch(/^((hold )?roll )*score$/);
      expect(after.turn?.seat).toBe(1);
    }
  });

  test('leaves the held one of two equal dice where it is', () => {
    const start = gameAt({ players: [{}], dice: [1, 6, 6, 2, 6], rollsLeft: 1 });
    const held: Held = [false, false, true, false, true];
    const state = { ...start, turn: { ...start.turn, held } as NonNullable<GameState['turn']> };
    const action = chooseAction(level, state);
    if (action.type === 'hold') expect(action.held).toMatchObject({ 2: true, 4: true });
  });

  test('never gives up a Yahtzee', () => {
    for (const face of [1, 2, 3, 4, 5, 6] as const) {
      for (const rollsLeft of [0, 1, 2]) {
        for (const withSavedRolls of [false, true]) {
          const dice = [face, face, face, face, face] as const;
          const state = (yahtzee: number | null) => {
            const filled = { chance: 20, ones: 3, ...(yahtzee === null ? {} : { yahtzee }) };
            const players = [{ card: cardWith(filled) }];
            return gameAt({ players, dice, rollsLeft, withSavedRolls });
          };
          expect(chooseAction(level, state(null))).toEqual({ type: 'score', row: 'yahtzee' });
          expect(chooseAction(level, state(50))).toMatchObject({ type: 'score' });
        }
      }
    }
  });

  test('stops when one more roll cannot give more', () => {
    const card = fullCardExcept({ smallStraight: null });
    // Rolling the last die is as good, but not better.
    const state = gameAt({ players: [{ card }], dice: [1, 2, 3, 4, 6] });
    expect(chooseAction(level, state)).toEqual({ type: 'score', row: 'smallStraight' });
  });

  test('starts a turn with a roll, and has nothing to do after the game', () => {
    const state = startGame({ players: 1, withSavedRolls: false });
    expect(chooseAction(level, state)).toEqual({ type: 'roll' });
    expect(() => chooseAction(level, { ...state, turn: null })).toThrow(RangeError);
  });
});
