/** Made-up games for tests and for the page for developers. */
import type { Dice, GameState, Held, Player, Row } from '../../game/index.ts';
import { ROWS, startGame } from '../../game/index.ts';
import type { Seat, View } from '../../session/index.ts';

export const people = (count: number): Seat[] =>
  count === 1
    ? [{ kind: 'person', name: 'You' }]
    : Array.from({ length: count }, (_, index) => ({
        kind: 'person',
        name: `Player ${index + 1}`,
      }));
export const dot: Seat = { kind: 'bot', name: 'Dot', level: 'hard' };
export const pip: Seat = { kind: 'bot', name: 'Pip', level: 'easy' };

export type Filled = Partial<Record<Row, number>>;
export const player = (filled: Filled = {}, extraYahtzees = 0, savedRolls = 0): Player => ({
  card: {
    rows: Object.fromEntries(
      ROWS.map((row) => [row, filled[row] ?? null]),
    ) as Player['card']['rows'],
    extraYahtzees,
  },
  savedRolls,
});

type Made = {
  seats?: readonly Seat[];
  players?: readonly Player[];
  /** Whose turn it is. `null` is the end. */
  seat?: number | null;
  dice?: Dice | null;
  held?: Held;
  rollsLeft?: number;
  withSavedRolls?: boolean;
};

/** A game in any state, without playing up to there. What is not given is as if nothing happened. */
export function viewOf(made: Made & Partial<View> = {}): View {
  const { seats = people(1), players, seat = 0, dice = null, withSavedRolls = false } = made;
  const { held = [false, false, false, false, false], rollsLeft = dice ? 2 : 3, ...rest } = made;
  const start = startGame({ players: seats.length, withSavedRolls });
  const state: GameState = {
    ...start,
    players: start.players.map((empty, index) => {
      const given = players?.[index] ?? empty;
      return withSavedRolls ? given : { ...given, savedRolls: 0 };
    }),
    turn: seat === null ? null : { seat, rollsLeft, dice, held },
  };
  const isPerson = seat !== null && seats[seat]?.kind === 'person';
  const { rolling = false, scoredBy = null, problem = null, hurrying = false } = rest;
  return {
    id: 'made-up',
    seats,
    you: null,
    state,
    rolling,
    rollMs: 900,
    hurrying,
    scoredBy,
    problem,
    canAct: isPerson && !rolling && !problem && scoredBy === null,
  };
}
