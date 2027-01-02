import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { CHECKS, type Check, checkProblems } from './main-branch.ts';

const run = (
  name: string,
  conclusion: string | null = 'success',
  slug = 'github-actions',
): Check => ({
  name,
  conclusion,
  app: { slug },
});
const good = CHECKS.map((name) => run(name));

test('a commit is fine when every check passed', () => {
  expect(checkProblems([...good, run('Something else', 'failure')])).toEqual([]);
});

test.each([
  ['failed', run('Android app', 'failure')],
  ['still runs', run('Android app', null)],
  ['was skipped', run('Android app', 'skipped')],
  ['is of someone else', run('Android app', 'success', 'other-app')],
])('a check that %s stops it', (_, other) => {
  const runs = [...good.filter(({ name }) => name !== 'Android app'), other];
  expect(checkProblems(runs)).toHaveLength(1);
  expect(checkProblems(runs)[0]).toContain('"Android app"');
});

test('these are the checks that GitHub runs, and that docs/releasing.md protects `main` with', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const names = [...workflow.matchAll(/^ {4}name: ([A-Z].*)$|{ name: ([^,$]+), tests:/gm)];
  expect(names.map(([, one, other]) => one ?? other).sort()).toEqual([...CHECKS].sort());
  const docs = readFileSync('docs/releasing.md', 'utf8');
  for (const name of CHECKS) expect(docs).toContain(`"${name}"`);
});
