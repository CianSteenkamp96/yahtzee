import type { BotLevel } from '../bots/index.ts';
import type { Seat, Setup } from '../session/index.ts';

const BOT_NAMES = ['Dot', 'Pip', 'Bolt', 'Robin', 'Otto'];

type Wish = { people: number; bots: number; level: BotLevel; withSavedRolls: boolean };

/**
 * A game for so many people and bots. With several people on one device nobody is "you", because
 * this device would count their games as those of its owner.
 */
export function setupFor({ people, bots, level, withSavedRolls }: Wish): Setup {
  const seats: Seat[] = Array.from({ length: people }, (_, index) => ({
    kind: 'person',
    name: people === 1 ? 'You' : `Player ${index + 1}`,
  }));
  for (const name of BOT_NAMES.slice(0, bots)) seats.push({ kind: 'bot', name, level });
  return { seats, you: people === 1 ? 0 : null, withSavedRolls };
}
