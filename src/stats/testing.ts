import type { BotLevel } from '../bots/index.ts';
import type { Row } from '../game/index.ts';
import { startGame } from '../game/index.ts';
import { fullCardExcept } from '../game/testing.ts';
import type { Game } from './index.ts';

/** Made-up finished games for tests. */

type Made = {
  id?: string;
  /** In minutes, so that the numbers stay small. */
  finishedAt?: number;
  minutes?: number;
  seats?: readonly ('person' | BotLevel)[];
  you?: number | null;
  /** The total of each seat, in the order of play. Nobody has the upper bonus. */
  points?: readonly number[];
  /** What is on your card instead of `points`. Everything else is 0, and Chance 5. */
  card?: Partial<Record<Row, number>>;
  extraYahtzees?: number;
  withSavedRolls?: boolean;
  /** What you rolled in each turn. Everyone else always rolls five sixes. */
  rolls?: readonly (readonly string[])[];
};

const MINUTE = 60_000;
let made = 0;

/** Not every one is possible under the rules, because counting does not ask. */
export function madeUp(options: Made = {}): Game {
  const { id = `made-up-${++made}`, finishedAt = 1, minutes = 10, you = 0, rolls = [] } = options;
  const { points = [200, 100], card, extraYahtzees = 0, withSavedRolls = false } = options;
  const { seats = points.map((_, seat) => (seat === 0 ? 'person' : 'easy')) } = options;
  const state = startGame({ players: seats.length, withSavedRolls });
  return {
    id,
    finishedAt: finishedAt * MINUTE,
    playedMs: minutes * MINUTE,
    seats: seats.map((seat) =>
      seat === 'person' ? { kind: 'person' } : { kind: 'bot', level: seat },
    ),
    you,
    state: {
      ...state,
      turn: null,
      players: seats.map((_, seat) => ({
        savedRolls: 0,
        card:
          card && seat === you
            ? { ...fullCardExcept(card), extraYahtzees }
            : fullCardExcept({ chance: points[seat] ?? 0 }),
      })),
    },
    turns: rolls.flatMap((mine) =>
      seats.map((_, seat) => ({ rolls: seat === you ? mine : ['66666'], row: 'chance' as const })),
    ),
  };
}
