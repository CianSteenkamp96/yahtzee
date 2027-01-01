/** What the page with statistics says. */
import type { LastGame } from '../../stats/index.ts';

export const count = (number: number): string => number.toLocaleString('en-US');

/** 0% and 100% only when it is exactly that. */
export function share(part: number, all: number): string {
  const percent = Math.round((100 * part) / all);
  if (percent === 0 && part > 0) return '<1%';
  if (percent === 100 && part < all) return '>99%';
  return `${percent}%`;
}

export function time(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${count(Math.floor(minutes / 60))} h${rest > 0 ? ` ${rest} min` : ''}`;
}

const day = (ms: number) =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export const savedRollsWords = (withSavedRolls: boolean) =>
  withSavedRolls ? 'with saved rolls' : 'without saved rolls';

/** One game of the graph. `showsKind` if there are games with and without saved rolls. */
export const saysGame = (game: LastGame, showsKind: boolean): string =>
  [
    `${game.score}, ${game.result}, ${day(game.finishedAt)}`,
    ...(showsKind ? [savedRollsWords(game.withSavedRolls)] : []),
  ].join(', ');
