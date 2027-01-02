import type { Action } from '../game/index.ts';
import type { Stored } from './store.ts';

/** Time is passed in, so that tests do not wait. */
export type Clock = {
  /** Milliseconds since 1970. */
  now(): number;
  /** Does something later. Gives a function that calls it off. */
  after(ms: number, then: () => void): () => void;
};

/** How long the dice roll for a bot, and for a person who asks for nothing else. */
const SHORTEST_ROLL = 900;
/** As long as anybody can make the others wait. */
const LONGEST_ROLL = 2500;
/** After a score, to see it land, and so that a double tap does not roll for the next player. */
const SCORED = 700;
/** What a bot waits before its next action, after its previous one and the pause above. */
const BOT_WAITS = { roll: 700, hold: 500, score: 600 };
/** What is left of every wait when bots hurry. */
export const HURRY = 1 / 5;
/** After this long, storage that does not answer counts as not working. */
const PATIENCE = 5_000;
/** How long a game waits before it tries to save again by itself. */
export const TRY_AGAIN = 10_000;

/** How long the dice really roll when a screen asks for this. */
export const rollTime = (wanted?: number): number =>
  Number.isFinite(wanted)
    ? Math.min(Math.max(wanted as number, SHORTEST_ROLL), LONGEST_ROLL)
    : SHORTEST_ROLL;

/** How long nobody can do anything after this action. */
export const pauseAfter = (action: Action['type'], rollMs: number): number =>
  ({ roll: rollMs, hold: 0, score: SCORED })[action];

/** How long a bot thinks after the last action, or when a game goes on after opening it. */
export const botWait = (last: Action['type'] | null): number => BOT_WAITS[last ?? 'roll'];

/** Gives `otherwise` when the storage does not even answer after it was asked to stop. */
export function inTime<T>(
  clock: Clock,
  work: Promise<T>,
  otherwise: T,
  limitMs = 2 * PATIENCE,
): Promise<T> {
  let stop = () => {};
  const limit = new Promise<T>((resolve) => {
    stop = clock.after(limitMs, () => resolve(otherwise));
  });
  return Promise.race([work, limit]).finally(stop);
}

/** Does something with the storage, and asks it to stop when that takes too long. */
export function withPatience<T>(
  clock: Clock,
  work: (signal: AbortSignal) => Promise<T>,
  onSlow?: () => void,
): Promise<T> {
  const controller = new AbortController();
  const stop = clock.after(PATIENCE, () => {
    controller.abort();
    onSlow?.();
  });
  return work(controller.signal).finally(stop);
}

/** Asks the storage something, and gives up when there is no answer. Saving a step does not: see `session.ts`. */
export const askStore = <T>(
  clock: Clock,
  work: (signal: AbortSignal) => Promise<Stored<T>>,
): Promise<Stored<T>> => inTime(clock, withPatience(clock, work), { ok: false, reason: 'failed' });
