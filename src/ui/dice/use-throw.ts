import { useLayoutEffect, useState } from 'preact/hooks';
import { type Ground, planLongThrow } from './roll.ts';
import { type Hit, type Move, planMove, putDown, THROW_MS } from './throw.ts';

export type Throw = {
  /** For each die its path, or `null` when it lies still. Empty when nothing is thrown. */
  readonly moves: readonly (Move | null)[];
  /** What to hear and feel of the last roll. Another array for every roll, also when nothing flies. */
  readonly hits: readonly Hit[];
  /** From the render that brings the new roll until all dice lie still. */
  readonly throwing: boolean;
  /** Ends the throw at once. */
  readonly finish: () => void;
};

const STILL: readonly (Move | null)[] = [];
const SILENT: readonly Hit[] = [];
const lessMotion = () => matchMedia('(prefers-reduced-motion: reduce)');

/** How long the dice roll. Each name is saved with the settings, so it never changes its meaning. */
export const ROLL_MS = { short: THROW_MS, longer: 1600, long: 2500 } as const;
export type RollLength = keyof typeof ROLL_MS;
export const ROLL_LENGTHS = Object.keys(ROLL_MS) as readonly RollLength[];

/** Nobody waits for dice that do not roll, so with less motion it is always the short time. */
export const rollMsOf = (length: RollLength): number =>
  lessMotion().matches ? THROW_MS : ROLL_MS[length];

/** Milliseconds between two pulses of the motor, so that many hits do not run together. */
export const pulseGap = (rollMs: number): number => (rollMs > THROW_MS ? 65 : 0);

/** Dice next to each other, for where nothing else says how they lie. */
export const IN_A_ROW: Ground = {
  places: [-2, -1, 0, 1, 2].map((place) => ({ x: place * 1.2, y: 0, angle: 0 })),
  keepsHeld: true,
  edge: { left: -2.5, right: 2.5, top: -1.5, bottom: 1.5 },
};

/** Makes up a throw of `rollMs`, or puts the dice down when the device asks for less motion. */
export function throwDice(
  thrown: readonly boolean[],
  rollMs: number,
  ground: () => Ground = () => IN_A_ROW,
  random: () => number = Math.random,
): Pick<Throw, 'moves' | 'hits'> {
  if (lessMotion().matches) {
    return { moves: STILL, hits: putDown(random, thrown.filter(Boolean).length) };
  }
  const side = random() < 0.5 ? -1 : 1;
  const moves =
    rollMs > THROW_MS
      ? planLongThrow(ground(), thrown, rollMs, random)
      : thrown.map((isThrown) => (isThrown ? planMove(random, side) : null));
  return { moves, hits: moves.flatMap((move) => move?.hits ?? []) };
}

/**
 * Throws the dice when `roll` changes. That must happen only when a roll happened, also a saved one,
 * and in the same render as its dice. The rest is read only then: `thrown` says which dice were not
 * held, `rollMs` how long it takes, and `ground` where the dice of this new roll lie.
 * The `roll` of the first render is a game that was already on, so it does not throw.
 */
export function useThrow({
  roll,
  thrown,
  rollMs = THROW_MS,
  ground,
}: {
  roll: string | number;
  thrown: readonly boolean[];
  rollMs?: number;
  ground?: () => Ground;
}): Throw {
  const [state, setState] = useState({ roll, moves: STILL, hits: SILENT, rollMs });
  let now = state;
  if (roll !== state.roll) {
    now = { roll, rollMs, ...throwDice(thrown, rollMs, ground) };
    setState(now);
  }
  const { moves, hits } = now;
  const finish = () => setState((last) => ({ ...last, moves: STILL }));

  // The one clock of a throw. It also runs when no die is on the screen.
  useLayoutEffect(() => {
    if (moves === STILL) return;
    const clock = setTimeout(finish, now.rollMs);
    const motion = lessMotion();
    motion.addEventListener('change', finish);
    return () => {
      clearTimeout(clock);
      motion.removeEventListener('change', finish);
    };
  }, [moves]);

  return { moves, hits, throwing: moves !== STILL, finish };
}
