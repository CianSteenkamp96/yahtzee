import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { creditsOf, groupsWithoutCredit, readAbout } from './about.ts';

const { version, credits, texts } = readAbout();
const textOf = (word: string) => {
  const text = credits.find(({ name }) => name.startsWith(word))?.text;
  return typeof text === 'number' ? texts[text] : null;
};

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
  expect(textOf('Preact')).toMatch(/Jason Miller[\s\S]*Permission is hereby granted/);
  expect(textOf('Geist')).toMatch(/Geist[\s\S]*SIL OPEN FONT LICENSE/i);
  expect(textOf('Sound of dice on wood')).toBeNull();
});

test('what Gradle puts in the app comes with the text of its licence, which is there once', () => {
  for (const name of ['AndroidX', 'Kotlin', 'Guava', 'JSpecify']) {
    expect(textOf(name)).toMatch(/Apache License\s+Version 2.0[\s\S]*END OF TERMS AND CONDITIONS/);
  }
  expect(new Set(texts).size).toBe(texts.length);
});

const TABLE = `| What | Licence | Package |
|---|---|---|
| [One](https://one.example) for phones | MIT | \`@one/app\` |
| A picture | CC0 | |
| Two | MIT | \`@two/app\` |`;

test('each package has the text of its own licence, also with names that look alike', () => {
  const packages = new Map([
    ['@two/app', 'Text of two'],
    ['@one/app', 'Text of one'],
  ]);
  expect(creditsOf(TABLE, packages, new Map())).toEqual({
    credits: [
      { name: 'One for phones', licence: 'MIT', text: 0 },
      { name: 'A picture', licence: 'CC0', text: null },
      { name: 'Two', licence: 'MIT', text: 1 },
    ],
    texts: ['Text of one', 'Text of two'],
  });
});

test('a package without the text of its licence stops the build', () => {
  const packages = new Map([['@one/app', 'Text of one']]);
  expect(() => creditsOf(TABLE, packages, new Map([['Apache-2.0', 'Text']]))).toThrow('@two/app');
});

test('a package without a line in CREDITS.md stops the build', () => {
  const packages = new Map([
    ['@one/app', 'Text of one'],
    ['@three/app', 'Text of three'],
  ]);
  expect(() => creditsOf(TABLE, packages, new Map())).toThrow('Not in CREDITS.md: @three/app');
});

/** What `android/gradle.lockfile` looks like. */
const LOCK = `# Generated
androidx.core:core:1.19.1=releaseRuntimeClasspath
androidx.window:window:1.5.1=releaseRuntimeClasspath
org.one.more:thing:1.0=releaseRuntimeClasspath
org.one:thing:1.0=releaseRuntimeClasspath
empty=`;
const withCredit = (...groups: string[]) =>
  [TABLE, ...groups.map((group) => `| Something | MIT | \`${group}\` |`)].join('\n');

test('everything that Gradle puts in the app has a line in CREDITS.md', () => {
  const read = (path: string) => readFileSync(path, 'utf8');
  const lock = read('android/app/gradle.lockfile');
  expect(lock).toContain('androidx.webkit:webkit:');
  expect(groupsWithoutCredit(read('CREDITS.md'), lock)).toEqual([]);
});

test('a library without a line is found, also when its name begins like another', () => {
  expect(groupsWithoutCredit(withCredit('androidx.*', 'org.one', 'org.one.more'), LOCK)).toEqual(
    [],
  );
  expect(groupsWithoutCredit(withCredit('androidx.core', 'org.one'), LOCK)).toEqual([
    'androidx.window',
    'org.one.more',
  ]);
});
