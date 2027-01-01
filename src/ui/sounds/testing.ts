/** Throws and what they sound like, without a browser. */
import { planRoll } from '../dice/roll.ts';
import { type Hit, planMove, THROW_MS } from '../dice/throw.ts';
import { IN_A_ROW } from '../dice/use-throw.ts';
import type { Knock } from './plan.ts';
import { KNOCK_MS, RATE } from './sets.ts';

/** What a throw of so many dice gives to hear, as `throwDice` makes it. */
export function hitsOfDice(
  dice: number,
  random: () => number = Math.random,
  rollMs: number = THROW_MS,
): Hit[] {
  const thrown = [0, 1, 2, 3, 4].map((die) => die < dice);
  const moves =
    rollMs > THROW_MS
      ? planRoll(IN_A_ROW, thrown, rollMs, random)
      : thrown.map((isThrown) => (isThrown ? planMove(random, 1) : null));
  return moves.flatMap((move) => move?.hits ?? []);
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
