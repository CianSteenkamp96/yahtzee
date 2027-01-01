import { fairDie } from '../game/index.ts';

const byte = new Uint8Array(1);

/** Rolls the dice of every game on this device. See decision 0002. */
export const rollDie = fairDie(() => {
  crypto.getRandomValues(byte);
  return byte[0] as number;
});
