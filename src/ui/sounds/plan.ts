import type { Hit } from '../dice/throw.ts';
import { KNOCKS, LOUDNESS, type SoundSet } from './sets.ts';

/** One recording, played at one moment of a throw. */
export type Knock = {
  /** Milliseconds after the start of the throw. */
  readonly at: number;
  /** Which knock of the set, from 0. */
  readonly recording: number;
  /** 1 is as recorded. Slower is also lower. */
  readonly speed: number;
  readonly volume: number;
};

/** Dice in a cup knock softly before they fly. */
const RATTLE = { everyMs: 45, force: 0.22, untilMs: 60 };

function rattle(first: number): Hit[] {
  const count = Math.max(0, Math.floor((first - RATTLE.untilMs) / RATTLE.everyMs));
  return Array.from({ length: count }, (_, index) => ({
    at: index * RATTLE.everyMs,
    force: RATTLE.force,
  }));
}

/**
 * Chooses what to play for the hits of a throw. `random` only makes throws sound different. It gets no
 * dice, so a throw sounds the same whatever it gives.
 */
export function planKnocks(hits: readonly Hit[], set: SoundSet, random: () => number): Knock[] {
  const first = Math.min(...hits.map(({ at }) => at));
  const early = set === 'leather' && hits.length > 0 ? rattle(first) : [];
  let last = -1;
  return [...early, ...hits]
    .sort((a, b) => a.at - b.at)
    .map(({ at, force }) => {
      // Any knock but the last one.
      const step = 1 + Math.floor(random() * (KNOCKS - 1));
      last = last < 0 ? Math.floor(random() * KNOCKS) : (last + step) % KNOCKS;
      const louder = 10 ** ((random() * 6 - 3) / 20);
      return {
        at,
        recording: last,
        speed: 0.92 + 0.16 * random(),
        volume: LOUDNESS[set] * force * louder,
      };
    });
}

/** What a file that `scripts/sounds.ts` made holds: 16 bits for each sample, after 44 bytes. */
export const samplesOf = (file: ArrayBuffer): Float32Array<ArrayBuffer> =>
  Float32Array.from(new Int16Array(file, 44), (sample) => sample / 32768);
