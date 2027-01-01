/**
 * Works out how many points each level gets on average when it plays alone.
 *
 * node scripts/bot-scores.ts         Exact, for medium, hard and the best possible play: it goes through
 *                                    the whole game. Takes about five minutes.
 * node scripts/bot-scores.ts --play  Plays games, for the average of easy and for how often a level beats
 *                                    another. Takes about a minute.
 */
import { average, pointsOf } from '../src/bots/testing.ts';
import type { OutlookModule } from './bot-table/solve.ts';
import { solve, worthIn } from './bot-table/solve.ts';

const START = { filled: 0, extraCounts: false, upper: 0 };
const inBots = (file: string, name: string): OutlookModule => ({
  file: new URL(`../src/bots/${file}`, import.meta.url).href,
  name,
});
const PLAYERS: [string, OutlookModule?][] = [
  ['medium', inBots('medium.ts', 'mediumOutlook')],
  ['hard', inBots('hard.ts', 'hardOutlook')],
  ['best possible'],
];

async function workOut(withSavedRolls: boolean) {
  for (const [name, outlook] of PLAYERS) {
    const points = worthIn(await solve(withSavedRolls, outlook), START, 0);
    console.log(`  ${name}: ${points.toFixed(2)}`);
  }
}

function playGames(withSavedRolls: boolean) {
  const easy = pointsOf('easy', { games: 30_000, withSavedRolls });
  // Each level gets dice of its own, otherwise medium and hard would be lucky in the same games.
  const medium = pointsOf('medium', { games: 1500, withSavedRolls, seed: 1 });
  const hard = pointsOf('hard', { games: 1500, withSavedRolls, seed: 2 });
  console.log(`  easy: ${average(easy).toFixed(1)}`);
  console.log(`  hard beats medium: ${(100 * chanceToBeat(hard, medium)).toFixed(0)}%`);
  console.log(`  medium beats easy: ${(100 * chanceToBeat(medium, easy)).toFixed(0)}%`);
}

/** Players do not influence each other, so every game of the one can be compared with every game of the other. */
function chanceToBeat(one: readonly number[], other: readonly number[]): number {
  const wins = one.map((points) => average(other.map((each) => (points > each ? 1 : 0))));
  return average(wins);
}

for (const withSavedRolls of [false, true]) {
  console.log(`Saved rolls ${withSavedRolls ? 'on' : 'off'}`);
  if (process.argv.includes('--play')) playGames(withSavedRolls);
  else await workOut(withSavedRolls);
}
