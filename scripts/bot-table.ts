/**
 * Makes the table that the hard bot plans with: node scripts/bot-table.ts
 *
 * Run it after every change to the rules or to a file that the table depends on, also to a comment.
 * `npm test` says when. It takes one to two minutes. Then `git diff src/bots/table.ts` shows if the numbers
 * changed or only the fingerprint. If they did, run `node scripts/bot-scores.ts` and update decision 0006.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fingerprint } from './bot-table/fingerprint.ts';
import { pack } from './bot-table/pack.ts';
import { solve } from './bot-table/solve.ts';
import { squeeze } from './bot-table/squeeze.ts';

const { numbers, scales } = squeeze(await solve(false), await solve(true));
const text = `/** Made by \`node scripts/bot-table.ts\`. Do not change it by hand. Decision 0006 tells how it works. */
export const FINGERPRINT = '${fingerprint()}';
// biome-ignore format: one number for each product
export const SCALES: readonly number[] = [${scales.join(', ')}];
export const PACKED =
  '${pack(numbers)}';
`;
writeFileSync(resolve(import.meta.dirname, '../src/bots/table.ts'), text);
