/**
 * Works out how many points a player gets on average who plays alone: node scripts/bot-scores.ts
 *
 * The answers are exact, because it goes through the whole game and not through a number of games. Easy
 * has no outlook, so the tests measure that one by playing. It takes a few minutes.
 */
import type { OutlookModule } from './bot-table/solve.ts';
import { solve, worthIn } from './bot-table/solve.ts';

const START = { filled: 0, yahtzee50: false, upper: 0 };
const inBots = (file: string, name: string): OutlookModule => ({
  file: new URL(`../src/bots/${file}`, import.meta.url).href,
  name,
});
const PLAYERS: [string, OutlookModule?][] = [
  ['medium', inBots('medium.ts', 'mediumOutlook')],
  ['hard', inBots('hard.ts', 'hardOutlook')],
  ['best possible'],
];

for (const withSavedRolls of [false, true]) {
  for (const [name, outlook] of PLAYERS) {
    const points = worthIn(await solve(withSavedRolls, outlook), START, 0);
    console.log(`Saved rolls ${withSavedRolls ? 'on ' : 'off'} ${points.toFixed(3)} ${name}`);
  }
}
