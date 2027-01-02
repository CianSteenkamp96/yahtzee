/** Playing a game on this device. Other folders import only this file. See decision 0007. */
import { rollDie } from './dice.ts';
import type { Games } from './games.ts';
import { gamesOn } from './games.ts';
import type { Clock } from './pace.ts';
import type { GameCopy } from './second-copy.ts';
import { indexedDbStore } from './store.ts';

export type { FinishedResult, Games, OpenResult, StartResult } from './games.ts';
export type { SavedGame, SavedTurn, Seat, Setup } from './saved-game.ts';
export { isSetup } from './saved-game.ts';
export type { GameCopy } from './second-copy.ts';
export type { ActResult, Listener, Session, Step, View } from './session.ts';

const clock: Clock = {
  now: () => Date.now(),
  after(ms, then) {
    const timer = setTimeout(then, ms);
    return () => clearTimeout(timer);
  },
};

/** 128 random bits. Not `randomUUID`, because that does not work on a plain http address. */
const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

/** The app needs this once. `gameCopy` is where the Android app keeps finished games a second time. */
export const gamesOnThisDevice = (gameCopy: GameCopy | null = null): Games =>
  gamesOn({ store: indexedDbStore(), clock, rollDie, newId, gameCopy });
