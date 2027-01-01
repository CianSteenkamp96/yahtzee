import type { RollDie } from './game.ts';
import type { Die } from './rows.ts';

/** The highest multiple of 6 in a byte. */
const FAIR_BYTES = 252;

/**
 * Makes fair dice out of fair random bytes. 252 to 255 are drawn again, because they would give
 * 1 to 4 a little more chance than 5 and 6.
 */
export function fairDie(randomByte: () => number): RollDie {
  return () => {
    let byte = randomByte();
    while (byte >= FAIR_BYTES) byte = randomByte();
    return ((byte % 6) + 1) as Die;
  };
}
