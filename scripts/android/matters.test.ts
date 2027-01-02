import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { changedIn, matters } from './matters.ts';
import { usedBy } from './testing.ts';

test.each([
  'android/app/build.gradle',
  'scripts/android/release.ts',
  'scripts/online.ts',
  'tests/android/Site.java',
  'src/platform/updates.ts',
  'package.json',
  'package-lock.json',
  '.github/workflows/ci.yml',
])('%s matters to a release, also between others', (path) => {
  expect(matters([path])).toBe(true);
  expect(matters(['README.md', path, 'src/game/index.ts'])).toBe(true);
});

test('what only changes the game or the docs does not matter', () => {
  const paths = ['README.md', 'docs/rules.md', 'src/game/index.ts', 'src/ui/start.tsx'];
  expect(matters([...paths, 'tests/e2e/get.spec.ts', 'docs/android/package.json'])).toBe(false);
});

test('without any change that we can see, it matters', () => {
  expect(matters([])).toBe(true);
});

test('every file that makes a release matters', () => {
  const starts = ['scripts/android/release.ts', 'scripts/android/web.ts', 'vite.config.ts'];
  const { files } = usedBy(...starts);
  expect(files).toContain('src/ui/app-name.ts');
  // Also what they read or start by its name.
  const named = files.flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/(['"`])([\w./-]+\.\w+)\1/g)].map(
      ([, , name = '']) => name,
    ),
  );
  const read = named.filter((name) => !/^(\.|node_modules\/)/.test(name) && existsSync(name));
  expect(read).toEqual(
    expect.arrayContaining(['tests/android/Site.java', 'scripts/android/lead.sh']),
  );
  expect([...files, ...read].filter((file) => !matters([file]))).toEqual([]);
});

const folder = mkdtempSync(join(tmpdir(), 'matters-test-'));
afterAll(() => rmSync(folder, { recursive: true }));
const git = (...words: string[]) =>
  execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@dice.test', ...words], {
    cwd: folder,
    stdio: 'pipe',
  });
const commit = (path: string, text: string) => {
  writeFileSync(join(folder, path), text);
  git('add', '--all');
  git('commit', '--quiet', '--message', path);
};
/** As GitHub starts it in `folder`. Gives what it tells the next step. */
function tell(event: string) {
  const output = join(tmpdir(), `${basename(folder)}-output`);
  writeFileSync(output, '');
  const env = { ...process.env, GITHUB_EVENT_NAME: event, GITHUB_OUTPUT: output };
  const script = resolve('scripts/android/matters.ts');
  execFileSync(process.execPath, [script], { env, cwd: folder, stdio: 'pipe' });
  const told = readFileSync(output, 'utf8');
  rmSync(output);
  return told;
}

test('only a pull request that we can compare with its base can go without', () => {
  git('init', '--quiet', '--initial-branch=main');
  mkdirSync(join(folder, 'android'));
  commit('android/side.json', 'a file of some length, so that git sees that it moved\n');
  commit('readme', '1');
  // Not a merge, so this is not what GitHub makes of a pull request.
  expect(() => changedIn(folder)).toThrow();
  expect(tell('pull_request')).toBe('');

  git('switch', '--quiet', '--create', 'docs');
  commit('readme', '2');
  commit('readme', '3');
  git('switch', '--quiet', 'main');
  commit('android/of-main', '');
  git('merge', '--quiet', '--no-ff', '--no-edit', 'docs');
  expect(changedIn(folder)).toEqual(['readme']);
  expect(tell('pull_request')).toBe('matters=no\n');
  for (const event of ['push', 'workflow_dispatch', 'workflow_call', '']) {
    expect(tell(event)).toBe('');
  }

  git('switch', '--quiet', '--create', 'move');
  git('mv', 'android/side.json', 'side é.json');
  commit('readme', '4');
  git('switch', '--quiet', 'main');
  git('merge', '--quiet', '--no-ff', '--no-edit', 'move');
  expect(changedIn(folder).sort()).toEqual(['android/side.json', 'readme', 'side é.json']);
  expect(tell('pull_request')).toBe('');
});

test('GitHub skips the practice only when it is told to', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const job = workflow.slice(workflow.indexOf('\n  release:'), workflow.indexOf('\n  safety:'));
  expect(job).toContain('fetch-depth: 2');
  expect(job).toMatch(/id: look\n\s+run: node scripts\/android\/matters\.ts\n/);
  expect(job.match(/steps\.look/g)).toHaveLength(1);
  expect(job).toMatch(
    /if: steps\.look\.outputs\.matters != 'no'\n\s+run: node scripts\/android\/release\.ts --practice\n/,
  );
});
