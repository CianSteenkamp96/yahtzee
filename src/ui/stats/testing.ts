/** Made-up finished games for tests and for the page for developers. */
import { ROWS } from '../../game/index.ts';
import { seeded } from '../../game/testing.ts';
import type { SavedGame, Seat } from '../../session/index.ts';
import { madeUp } from '../../stats/testing.ts';

const TABLES = [
  ['person', 'medium'],
  ['person', 'hard', 'easy'],
  ['person', 'person'],
  ['person', 'person', 'easy', 'medium'],
  ['person'],
] as const;
const NAMES = ['Ann', 'Ben', 'Dot', 'Pip'];
const DAY = 24 * 60;

/** Games of the shape that is saved. Every game is another one, and always the same. */
export function savedGames(
  options: { count?: number; kind?: 'with' | 'without' | 'both'; extraYahtzees?: number } = {},
): SavedGame[] {
  const { count = 60, kind = 'both', extraYahtzees = 0 } = options;
  const random = seeded(7);
  const between = (low: number, high: number) => low + Math.floor(random() * (high - low + 1));
  return Array.from({ length: count }, (_, index) => {
    const withSavedRolls = kind === 'both' ? index % 3 === 1 : kind === 'with';
    const seats = TABLES[index % TABLES.length] ?? ['person'];
    const hit = (chance: number, points: number) => (random() < chance ? points : 0);
    const isLucky = random() < 0.3;
    const game = madeUp({
      id: `made-up-${index}`,
      finishedAt: Date.UTC(2026, 11, 28, 19) / 60_000 - (count - index) * DAY,
      minutes: between(3, 25),
      seats,
      points: seats.map(() => between(150, 330)),
      card: {
        ones: between(1, 4),
        twos: 2 * between(1, 4),
        threes: 3 * between(2, 4),
        fours: 4 * between(2, 4),
        fives: 5 * between(2, 4),
        sixes: 6 * between(2, 4),
        threeOfAKind: between(15, 28),
        fourOfAKind: hit(0.7, between(12, 27)),
        fullHouse: hit(0.9, 25),
        smallStraight: hit(0.9, 30),
        largeStraight: hit(withSavedRolls ? 0.9 : 0.6, 40),
        yahtzee: isLucky ? 50 : 0,
        chance: between(14, 27),
      },
      extraYahtzees,
      withSavedRolls,
      rolls: Array.from({ length: 13 }, (_, turn) => {
        if (turn === 0 && isLucky) return ['55555'];
        const roll = Array.from({ length: 5 }, () => between(1, 6)).join('');
        const more = Array.from({ length: between(0, withSavedRolls && turn > 6 ? 4 : 2) });
        return [roll, ...more.map(() => `--${between(1, 6)}-${between(1, 6)}`)];
      }),
    });
    return {
      ...game,
      version: 1,
      step: 1,
      startedAt: 0,
      finishedAt: game.finishedAt ?? 0,
      seats: game.seats.map((seat, place): Seat => ({ ...seat, name: NAMES[place] ?? '' })),
      turns: game.turns.map((turn, place) => ({
        ...turn,
        row: ROWS[Math.floor(place / seats.length)] ?? 'chance',
      })),
    };
  });
}
