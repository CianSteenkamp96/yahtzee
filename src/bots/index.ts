/** The bots of docs/rules.md. Other folders import only this file. */
import type { Action, GameState } from '../game/index.ts';
import { easy } from './easy.ts';
import { hard } from './hard.ts';
import { medium } from './medium.ts';

export type BotLevel = 'easy' | 'medium' | 'hard';
/** From the weakest to the strongest. */
export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'medium', 'hard'];

const AFTER_A_ROLL: Record<BotLevel, (state: GameState) => Action> = { easy, medium, hard };

/**
 * The next action for the player whose turn it is. Do it and ask again, until the turn ends. A bot
 * remembers nothing and does not roll, so the same state always gives the same action. It can also take
 * over in the middle of a turn.
 */
export function chooseAction(level: BotLevel, state: GameState): Action {
  if (!state.turn) throw new RangeError('The game is over');
  return state.turn.dice ? AFTER_A_ROLL[level](state) : { type: 'roll' };
}
