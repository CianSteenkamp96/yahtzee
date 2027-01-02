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

/** These have one way in. Tests may also use their made-up cards, dice and games. */
const ONE_WAY_IN = ['game', 'bots', 'protocol', 'session', 'stats'];
const isOpen = (target: string, isTest: boolean) => {
  const folder = target.split('/')[0] ?? '';
  const open = [`${folder}/index.ts`, ...(isTest ? [`${folder}/testing.ts`] : [])];
  return !ONE_WAY_IN.includes(folder) || open.includes(target);
};

/** What in a file breaks the table. */
function problems(file: string, text: string): string[] {
  const folder = folderOf(file);
  const isTest = file.includes('.test.') || file.endsWith('/testing.ts');
  const wrong = importsOf(text).filter((path) => {
    if (path.startsWith('.')) {
      const target = relative(SRC, resolve(SRC, file, '..', path));
      const targetFolder = folderOf(target);
      // The pages for developers also show made-up games.
      if (!isTest && folder !== 'dev' && target.endsWith('/testing.ts')) return true;
      if (targetFolder === folder) return false;
      return !(MAY_IMPORT[folder] ?? []).includes(targetFolder) || !isOpen(target, isTest);
    }
    if (path.startsWith('@capacitor')) return folder !== 'platform';
    if (path.startsWith('cloudflare:')) return folder !== 'server';
    if (isTest) return false;
    if (path.startsWith('preact')) return folder !== 'ui' && folder !== 'dev';
    return PURE.includes(folder);
  });
  // A bot never gets hold of a roll, not even to try one out. `*` would hide it.
  const usesRolls = /\*|\b(?:play|fairDie|RollDie)\b/;
  const fromGame = text.match(/^\s*(?:import|export)[^;]*from '[^']*game\/index\.ts'/gm) ?? [];
  const importsLater = /\bimport\(\s*['"][^'"]*game\/index\.ts/.test(text);
  if (folder === 'bots' && !isTest) {
    if (importsLater || fromGame.some((line) => usesRolls.test(line))) wrong.push('can roll');
  }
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

  test('going around the one way into a folder is noticed', () => {
    const text =
      "import '../game/index.ts'; import '../game/card.ts'; import '../game/testing.ts';";
    expect(problems('bots/a.ts', text)).toEqual(['../game/card.ts', '../game/testing.ts']);
    expect(problems('bots/a.test.ts', text)).toEqual(['../game/card.ts']);
    expect(problems('bots/a.ts', "import '../game';")).toEqual(['../game']);
    expect(problems('game/a.ts', "import './card.ts';")).toEqual([]);
    expect(
      problems('session/a.ts', "import '../bots/hard.ts'; import '../bots/index.ts';"),
    ).toEqual(['../bots/hard.ts']);
    expect(
      problems('ui/a.ts', "import '../session/store.ts'; import '../session/index.ts';"),
    ).toEqual(['../session/store.ts']);
    expect(problems('ui/a.ts', "import '../stats/statistics.ts';")).toHaveLength(1);
    expect(problems('game/a.ts', "import './testing.ts';")).toEqual(['./testing.ts']);
  });

  test('a bot that can roll is noticed', () => {
    const importing = (name: string) => `import { ROWS, ${name} } from '../game/index.ts';`;
    for (const name of ['play', 'fairDie', 'type RollDie']) {
      expect(problems('bots/a.ts', importing(name))).toEqual(['can roll']);
      expect(problems('bots/a.test.ts', importing(name))).toEqual([]);
    }
    expect(problems('bots/a.ts', "import * as rules from '../game/index.ts';")).toEqual([
      'can roll',
    ]);
    expect(problems('bots/a.ts', "export { play } from '../game/index.ts';")).toEqual(['can roll']);
    expect(problems('bots/a.ts', "export * from '../game/index.ts';")).toEqual(['can roll']);
    expect(problems('bots/a.ts', "const a = await import('../game/index.ts');")).toEqual([
      'can roll',
    ]);
    expect(problems('bots/a.ts', importing('choices'))).toEqual([]);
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
