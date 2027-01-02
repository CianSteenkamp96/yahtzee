import { expect, test } from 'vitest';
import { runs } from './rehearse.ts';

const about = (version: string, more = '') =>
  `Back About Yahtzee for friends. Version ${version} Look for a new version ${more}`;

test('About says which version runs', () => {
  expect(runs(about('2.0.3', 'You have the newest version.'), '2.0.3')).toBe(true);
  expect(runs(about('2.0.3'), '2.0.2')).toBe(false);
  expect(runs(about('2.0.31'), '2.0.3')).toBe(false);
});

test.each(['did not start. Look again to give it another try.', 'is here. You can use it'])(
  'a version that only %s does not run',
  (words) => {
    const text = about('2.0.2', `Version 2.0.3 ${words}`);
    expect(runs(text, '2.0.3')).toBe(false);
    expect(runs(text, '2.0.2')).toBe(true);
  },
);
