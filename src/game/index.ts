/** The rules of docs/rules.md. Other folders import only this file. */
export type { Choice, Scorecard } from './card.ts';
export { choices, scoreRow, totals } from './card.ts';
export { fairDie } from './fair.ts';
export type {
  Action,
  GameState,
  Held,
  Player,
  PlayResult,
  Refusal,
  RollDie,
  Turn,
} from './game.ts';
export { nextRoll, play, startGame, winners } from './game.ts';
export type { ReadResult } from './read.ts';
export { readGame } from './read.ts';
export type { Dice, Die, Row } from './rows.ts';
export { ROWS, UPPER_ROWS } from './rows.ts';
