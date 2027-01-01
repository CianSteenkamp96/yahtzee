import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

/** Which folders in src/ each folder may import, also `dev/` next to it. The same table as in AGENTS.md. */
const MAY_IMPORT: Record<string, string[]> = {
  game: [],
  bots: ['game'],
  protocol: ['game', 'bots'],
  session: ['game', 'bots', 'protocol'],
  server: ['game', 'bots', 'protocol'],
  platform: [],
  stats: ['game', 'bots'],
  ui: ['game', 'bots', 'protocol', 'session', 'platform', 'stats'],
  dev: ['game', 'bots', 'protocol', 'session', 'platform', 'stats', 'ui'],
};
/** Only the rules and plain calculations. They use no packages, and nothing that rolls or tells the time. */
const PURE = ['game', 'bots', 'protocol', 'stats'];
const SRC = resolve('src');

const filesIn = (folder: string) =>
  readdirSync(join(SRC, folder), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => join(folder, file));
const files = [...filesIn('.'), ...filesIn('../dev')];
/** The first folder of a path from src/. */
const folderOf = (path: string) => path.replace(/^\.\.\/(?=dev\/)/, '').split('/')[0] ?? '';
const textOf = (file: string) => readFileSync(join(SRC, file), 'utf8');
const importsOf = (text: string) =>
  [...text.matchAll(/(?:\bfrom\s+|\bimport\s+|\bimport\(\s*)['"]([^'"]+)['"]/g)].map(
    (match) => match[1] ?? '',
  );

/** The rules have one way in. Tests may also use their made-up cards and dice. */
const isOpen = (target: string, isTest: boolean) =>
  target.split('/')[0] !== 'game' ||
  target === 'game/index.ts' ||
  (isTest && target === 'game/testing.ts');

/** What in a file breaks the table. */
function problems(file: string, text: string): string[] {
  const folder = folderOf(file);
  const isTest = file.includes('.test.');
  const wrong = importsOf(text).filter((path) => {
    if (path.startsWith('.')) {
      const target = relative(SRC, resolve(SRC, file, '..', path));
      const targetFolder = folderOf(target);
      if (targetFolder === folder) return false;
      return !(MAY_IMPORT[folder] ?? []).includes(targetFolder) || !isOpen(target, isTest);
    }
    if (path.startsWith('@capacitor')) return folder !== 'platform';
    if (path.startsWith('cloudflare:')) return folder !== 'server';
    if (isTest) return false;
    if (path.startsWith('preact')) return folder !== 'ui' && folder !== 'dev';
    return PURE.includes(folder);
  });
  const impure = /\bMath\.random\b|\bcrypto\.|\bDate\.now\b|\bnew Date\(\)|\bperformance\.now\b/;
  if (PURE.includes(folder) && !isTest && impure.test(text)) wrong.push('rolls or tells the time');
  return wrong;
}

describe('layers', () => {
  test('every folder in src/ is in the table', () => {
    const folders = new Set(files.map(folderOf));
    expect([...folders].filter((folder) => !(folder in MAY_IMPORT))).toEqual([]);
  });

  test.each(files)('%s uses only what it may', (file) => {
    expect(problems(file, textOf(file))).toEqual([]);
  });

  test('a wrong import is noticed', () => {
    const text = "import '../ui/b.ts'; import { c } from './c.ts'; import x from 'left-pad';";
    expect(problems('game/a.ts', text)).toEqual(['../ui/b.ts', 'left-pad']);
    expect(problems('ui/a.ts', "import '@capacitor/core'; import '../server/b.ts';")).toHaveLength(
      2,
    );
  });

  test('going around the one way into the rules is noticed', () => {
    const text =
      "import '../game/index.ts'; import '../game/card.ts'; import '../game/testing.ts';";
    expect(problems('bots/a.ts', text)).toEqual(['../game/card.ts', '../game/testing.ts']);
    expect(problems('bots/a.test.ts', text)).toEqual(['../game/card.ts']);
    expect(problems('bots/a.ts', "import '../game';")).toEqual(['../game']);
    expect(problems('game/a.ts', "import './card.ts';")).toEqual([]);
  });

  test('pages for developers follow the table too, and the app never uses them', () => {
    expect(files).toContain('../dev/dice.tsx');
    expect(problems('../dev/a.tsx', "import '../src/ui/b.ts'; import 'preact';")).toEqual([]);
    expect(problems('../dev/a.tsx', "import '../src/server/b.ts';")).toHaveLength(1);
    expect(problems('../dev/a.tsx', "import '../src/game/card.ts';")).toHaveLength(1);
    expect(problems('ui/a.ts', "import '../../dev/b.ts';")).toHaveLength(1);
  });

  test('rules that roll by themselves are noticed', () => {
    expect(problems('game/a.ts', 'const die = Math.random();')).toEqual([
      'rolls or tells the time',
    ]);
    expect(problems('session/a.ts', 'const now = Date.now();')).toEqual([]);
  });
});
