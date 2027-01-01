import { KNOCK_MS, KNOCKS, RATE } from './sets.ts';

/** How long a beep falls, and when it is gone. */
const FALL = 0.05;
const GONE = 0.07;

/** Made in code: short square waves that fall, as in an old game. In the same form as a recording. */
export function arcade(): Float32Array<ArrayBuffer> {
  const length = (KNOCK_MS * RATE) / 1000;
  const samples = new Float32Array(KNOCKS * length);
  for (let knock = 0; knock < KNOCKS; knock++) {
    const highest = 500 * 2 ** (knock / (KNOCKS - 1));
    let turn = 0;
    for (let index = 0; index < GONE * RATE; index++) {
      const seconds = index / RATE;
      turn += (highest * 3 ** -Math.min(1, seconds / FALL)) / RATE;
      const volume = (1 - seconds / GONE) ** 2;
      samples[knock * length + index] = (turn % 1 < 0.5 ? 1 : -1) * volume;
    }
  }
  return samples;
}
