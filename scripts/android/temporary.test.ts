import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeEach, expect, test } from 'vitest';

const folder = mkdtempSync(join(tmpdir(), 'temporary-test-'));
afterAll(() => rmSync(folder, { recursive: true }));
beforeEach(() => expect(readdirSync(folder)).toEqual([]));

/** A release in a process of its own: two folders in each other, with a file in both, and then `step`. */
async function release(step: string, signal?: NodeJS.Signals) {
  const code = `
    import { writeFileSync } from 'node:fs';
    import { withTemporary } from ${JSON.stringify(resolve('scripts/android/temporary.ts'))};
    await withTemporary(async (outer) => {
      writeFileSync(outer + '/file', '');
      await withTemporary(async (inner) => {
        writeFileSync(inner + '/file', '');
        console.log('made');
        ${step}
      });
    });
    console.log('after');`;
  const child = spawn(process.execPath, ['--input-type=module', '--eval', code], {
    env: { ...process.env, TMPDIR: folder },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  let said = '';
  child.stdout.on('data', (data) => {
    said += data;
    if (signal && said.includes('made')) child.kill(signal);
  });
  const [exitCode] = await once(child, 'close');
  return { said, exitCode, left: readdirSync(folder) };
}

test('after a release nothing of it is left', async () => {
  const { said, exitCode, left } = await release('');
  expect({ said, exitCode, left }).toEqual({ said: 'made\nafter\n', exitCode: 0, left: [] });
});

test.each([
  ['a step fails', `throw new Error('no');`],
  ['the process ends', 'process.exit(1);'],
  [
    'something else goes wrong while it stops',
    `process.prependListener('exit', () => { throw new Error('also'); }); throw new Error('no');`,
  ],
])('nothing of a release is left when %s', async (_, step) => {
  const { said, exitCode, left } = await release(step);
  expect(said).toBe('made\n');
  expect(exitCode).not.toBe(0);
  expect(left).toEqual([]);
});

test.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)(
  'nothing of a release is left when someone stops it with %s',
  async (signal) => {
    const { said, exitCode, left } = await release(
      'await new Promise((done) => setTimeout(done, 20_000));',
      signal,
    );
    expect({ said, exitCode, left }).toEqual({ said: 'made\n', exitCode: 1, left: [] });
  },
);
