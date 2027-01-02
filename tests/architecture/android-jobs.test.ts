import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('GitHub runs every test of the Android app, except the one for old phones', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const named = [...workflow.matchAll(/\btests: ([\w. -]+?) }/g)].flatMap(([, names = '']) =>
    names.split(' ').map((name) => `${name}.ts`),
  );
  const specs = readdirSync('tests/android').filter((file) => file.endsWith('.spec.ts'));
  expect(named.sort()).toEqual(specs.filter((file) => file !== 'older.spec.ts').sort());
});
