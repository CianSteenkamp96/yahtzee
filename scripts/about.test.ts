import { expect, test } from 'vitest';
import { creditsOf, readAbout } from './about.ts';

const { version, credits } = readAbout();

test('the version is the one of this package', () => {
  expect(version).toMatch(/^\d+\.\d+\.\d+$/);
});

test('the credits are the list of CREDITS.md, without the signs of Markdown', () => {
  expect(credits.map(({ name }) => name)).toEqual(
    expect.arrayContaining(['Preact', 'Geist, the font, from Fontsource']),
  );
  for (const { name, licence } of credits) expect(`${name} ${licence}`).not.toMatch(/[[\]|]|http/);
});

test('a package comes with the text of its own licence', () => {
  const textOf = (word: string) => credits.find(({ name }) => name.startsWith(word))?.text;
  expect(textOf('Preact')).toMatch(/Jason Miller[\s\S]*Permission is hereby granted/);
  expect(textOf('Geist')).toMatch(/Geist[\s\S]*SIL OPEN FONT LICENSE/i);
});

test('a package without a line in CREDITS.md stops the build', () => {
  const table = '| What | Licence |\n|---|---|\n| [One](https://one.example) | MIT |';
  const one = { name: 'One', licence: 'MIT', text: 'All of it' };
  expect(creditsOf(table, new Map([['one', 'All of it']]))).toEqual([one]);
  const two = new Map([
    ['one', 'All of it'],
    ['two', 'More'],
  ]);
  expect(() => creditsOf(table, two)).toThrow('Not in CREDITS.md: two');
});
