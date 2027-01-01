import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { KNOCK_MS, KNOCKS } from '../src/ui/sounds/sets.ts';
import { CUTS, SOURCES } from './sounds/cuts.ts';

const credits = readFileSync('CREDITS.md', 'utf8').split('\n');

test.each(Object.entries(SOURCES))('CREDITS.md names %s with its page and licence', (_, source) => {
  const line = credits.find((each) => each.includes(`](${source.page})`));
  expect(line).toContain(source.author);
  expect(line).toContain(`| ${source.licence} |`);
});

test('every set has all its knocks, every recording is used, and no cut is used twice', () => {
  const all = Object.values(CUTS).flat();
  for (const cuts of Object.values(CUTS)) expect(cuts).toHaveLength(KNOCKS);
  expect(new Set(all.map(([source]) => source))).toEqual(new Set(Object.keys(SOURCES)));
  expect(new Set(all.map(String)).size).toBe(all.length);
  for (const [, , ms] of all) expect(ms).toBeLessThanOrEqual(KNOCK_MS);
});
