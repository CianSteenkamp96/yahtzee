import type { Scorecard } from './card.ts';
import { choices, emptyCard, scoreRow, totals } from './card.ts';
import type { Dice, Die, Row } from './rows.ts';
import { ROWS } from './rows.ts';

export type Held = readonly [boolean, boolean, boolean, boolean, boolean];

export type Player = { readonly card: Scorecard; readonly savedRolls: number };

export type Turn = {
  readonly seat: number;
  /** Regular rolls left in this turn. */
  readonly rollsLeft: number;
  /** `null` until the first roll. */
  readonly dice: Dice | null;
  readonly held: Held;
};

/** A whole game as plain JSON. Who sits in a seat, and if that is a bot, is not known here. */
export type GameState = {
  readonly version: 1;
  /** If the option "saved rolls" is on. */
  readonly withSavedRolls: boolean;
  /** In seat order. */
  readonly players: readonly Player[];
  /** `null` when the game is over. */
  readonly turn: Turn | null;
};

export type Action =
  | { readonly type: 'roll' }
  | { readonly type: 'hold'; readonly held: Held }
  | { readonly type: 'score'; readonly row: Row };

export type Refusal =
  | 'game-over'
  | 'roll-first'
  | 'no-rolls-left'
  | 'all-held'
  | 'row-filled'
  | 'joker-rule'
  | 'invalid';

export type PlayResult =
  | { readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly reason: Refusal };

/** Rolls one die. It is passed in, so that the rules never decide a roll. */
export type RollDie = () => Die;

export const MAX_PLAYERS = 6;
/** Regular rolls in every turn. */
export const REGULAR_ROLLS = 3;

const newTurn = (seat: number): Turn => ({
  seat,
  rollsLeft: REGULAR_ROLLS,
  dice: null,
  held: [false, false, false, false, false],
});

export function startGame(options: { players: number; withSavedRolls: boolean }): GameState {
  const { players, withSavedRolls } = options;
  if (!Number.isInteger(players) || players < 1 || players > MAX_PLAYERS) {
    throw new RangeError(`A game has 1 to ${MAX_PLAYERS} players, not ${players}`);
  }
  return {
    version: 1,
    withSavedRolls,
    players: Array.from({ length: players }, () => ({ card: emptyCard(), savedRolls: 0 })),
    turn: newTurn(0),
  };
}

/**
 * Does one action for the player whose turn it is, or refuses it and changes nothing. The caller
 * checks that the action comes from that player.
 */
export function play(state: GameState, action: Action, rollDie: RollDie): PlayResult {
  const { turn } = state;
  const player = turn && state.players[turn.seat];
  if (!player) return refuse('game-over');
  switch (action?.type) {
    case 'roll':
      return roll(state, turn, player, rollDie);
    case 'hold':
      if (!isHeld(action.held)) return refuse('invalid');
      if (!turn.dice) return refuse('roll-first');
      return allow({ ...state, turn: { ...turn, held: [...action.held] } });
    case 'score':
      return score(state, turn, player, action.row);
    default:
      return refuse('invalid');
  }
}

/** What a roll would use now. `null` when no roll is possible, also because all five dice are held. */
export function nextRoll(state: GameState): 'regular' | 'saved' | null {
  const { turn } = state;
  const player = turn && state.players[turn.seat];
  if (!player || turn.held.every(Boolean)) return null;
  return rollToUse(turn, player);
}

/** The seats with the highest total. Nobody until the game is over. */
export function winners(state: GameState): readonly number[] {
  if (state.turn) return [];
  const results = state.players.map((player) => totals(player.card).total);
  const highest = Math.max(...results);
  return results.flatMap((total, seat) => (total === highest ? [seat] : []));
}

/** `Array.from` turns holes into values, which `every` would skip. */
export const isHeld = (held: unknown): held is Held =>
  Array.isArray(held) &&
  held.length === 5 &&
  Array.from(held).every((value) => typeof value === 'boolean');

export const isDie = (die: unknown): die is Die =>
  Number.isInteger(die) && Number(die) >= 1 && Number(die) <= 6;

const allow = (state: GameState): PlayResult => ({ ok: true, state });
const refuse = (reason: Refusal): PlayResult => ({ ok: false, reason });

function rollToUse(turn: Turn, player: Player): 'regular' | 'saved' | null {
  if (turn.rollsLeft > 0) return 'regular';
  return player.savedRolls > 0 ? 'saved' : null;
}

function roll(state: GameState, turn: Turn, player: Player, rollDie: RollDie): PlayResult {
  const uses = rollToUse(turn, player);
  if (!uses) return refuse('no-rolls-left');
  if (turn.held.every(Boolean)) return refuse('all-held');
  const dice = turn.held.map((held, place) => (held && turn.dice?.[place]) || rollDie());
  if (!dice.every(isDie)) throw new RangeError(`These are not dice: ${dice}`);
  const next: Turn = {
    ...turn,
    dice: dice as unknown as Dice,
    rollsLeft: turn.rollsLeft - (uses === 'regular' ? 1 : 0),
  };
  const savedRolls = player.savedRolls - (uses === 'saved' ? 1 : 0);
  return allow({ ...withPlayer(state, turn.seat, { ...player, savedRolls }), turn: next });
}

function score(state: GameState, turn: Turn, player: Player, row: Row): PlayResult {
  if (!ROWS.includes(row)) return refuse('invalid');
  if (!turn.dice) return refuse('roll-first');
  if (player.card.rows[row] !== null) return refuse('row-filled');
  if (!choices(player.card, turn.dice).some((choice) => choice.row === row)) {
    return refuse('joker-rule');
  }
  const next = withPlayer(state, turn.seat, {
    card: scoreRow(player.card, turn.dice, row),
    savedRolls: player.savedRolls + (state.withSavedRolls ? turn.rollsLeft : 0),
  });
  const isOver = next.players.every(({ card }) => ROWS.every((each) => card.rows[each] !== null));
  const nextSeat = (turn.seat + 1) % next.players.length;
  return allow({ ...next, turn: isOver ? null : newTurn(nextSeat) });
}

const withPlayer = (state: GameState, seat: number, player: Player): GameState => ({
  ...state,
  players: state.players.map((other, index) => (index === seat ? player : other)),
});
