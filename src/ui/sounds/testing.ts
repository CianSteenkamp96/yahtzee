/** Throws and what they sound like, without a browser. */
import { vi } from 'vitest';
import { type Hit, THROW_MS, throwDice } from '../dice/index.ts';
import type { Knock } from './plan.ts';
import { KNOCK_MS, RATE } from './sets.ts';

/** What a throw of so many dice gives to hear in a game. */
export function hitsOfDice(
  dice: number,
  random: () => number = Math.random,
  rollMs: number = THROW_MS,
): readonly Hit[] {
  const thrown = [0, 1, 2, 3, 4].map((die) => die < dice);
  // A device that does not ask for less motion.
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const { hits } = throwDice(thrown, rollMs, undefined, random);
  vi.unstubAllGlobals();
  return hits;
}

/** What the speaker gets. */
export function mix(
  knocks: readonly Knock[],
  samples: Float32Array,
  rollMs: number = THROW_MS,
): Float32Array {
  const out = new Float32Array((rollMs * RATE) / 1000);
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
