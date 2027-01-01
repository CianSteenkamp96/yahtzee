import { useLayoutEffect, useState } from 'preact/hooks';
import { type Move, planMove, THROW_MS } from './throw.ts';

export type Throw = {
  /** For each die its path, or `null` when it lies still. Empty when nothing is thrown. */
  readonly moves: readonly (Move | null)[];
  /** From the render that brings the new roll until all dice lie still. */
  readonly throwing: boolean;
  /** Ends the throw at once. */
  readonly finish: () => void;
};

const STILL: readonly (Move | null)[] = [];
const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)');

/**
 * Throws the dice when `roll` changes. That must happen only when a roll happened, also a saved one,
 * and in the same render as its dice. `thrown` says which dice were not held, and is read only then.
 * The `roll` of the first render is a game that was already on, so it does not throw.
 */
export function useThrow({
  roll,
  thrown,
}: {
  roll: string | number;
  thrown: readonly boolean[];
}): Throw {
  const [state, setState] = useState({ roll, moves: STILL });
  let now = state;
  if (roll !== state.roll) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const moves = lessMotion().matches
      ? STILL
      : thrown.map((isThrown) => (isThrown ? planMove(Math.random, side) : null));
    now = { roll, moves };
    setState(now);
  }
  const { moves } = now;
  const finish = () => setState((last) => ({ ...last, moves: STILL }));

  // The one clock of a throw. It also runs when no die is on the screen.
  useLayoutEffect(() => {
    if (moves === STILL) return;
    const clock = setTimeout(finish, THROW_MS);
    const motion = lessMotion();
    motion.addEventListener('change', finish);
    return () => {
      clearTimeout(clock);
      motion.removeEventListener('change', finish);
    };
  }, [moves]);

  return { moves, throwing: moves !== STILL, finish };
}
