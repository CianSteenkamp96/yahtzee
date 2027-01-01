import type { Action, Held, Turn } from '../game/index.ts';

/**
 * Holds this many dice of each number, or rolls if that is already so. With doubles, the ones that are
 * held stay held.
 */
export function holdOrRoll(turn: Turn, counts: readonly number[]): Action {
  const wanted = [...counts];
  const held = [false, false, false, false, false];
  for (const already of [true, false]) {
    turn.dice?.forEach((die, place) => {
      const left = wanted[die - 1] ?? 0;
      if (turn.held[place] !== already || left === 0) return;
      held[place] = true;
      wanted[die - 1] = left - 1;
    });
  }
  if (held.every((isHeld, place) => isHeld === turn.held[place])) return { type: 'roll' };
  return { type: 'hold', held: held as unknown as Held };
}
