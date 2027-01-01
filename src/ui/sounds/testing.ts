/** Throws and what they sound like, without a browser. */
import { type Hit, hitsOf, planMove, THROW_MS } from '../dice/throw.ts';
import type { Knock } from './plan.ts';
import { KNOCK_MS, RATE } from './sets.ts';

/** Random numbers that are the same in every run. */
export function seeded(seed = 1) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

export const throwOf = (dice: number, random: () => number = Math.random): Hit[] =>
  Array.from({ length: dice }, () => hitsOf(planMove(random, 1))).flat();

/** What the speaker gets. */
export function mix(knocks: readonly Knock[], samples: Float32Array): Float32Array {
  const out = new Float32Array((THROW_MS * RATE) / 1000);
  const slot = (KNOCK_MS * RATE) / 1000;
  for (const { at, recording, speed, volume } of knocks) {
    const start = Math.round((at * RATE) / 1000);
    for (let index = 0; index * speed < slot - 1 && start + index < out.length; index++) {
      const sample = samples[recording * slot + Math.floor(index * speed)] ?? 0;
      out[start + index] = (out[start + index] ?? 0) + sample * volume;
    }
  }
  return out;
}
