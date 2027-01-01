import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { writeWorker } from './offline.ts';

let folder = '';
const write = (path: string, text: string) => writeFileSync(join(folder, path), text);

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dist-'));
  mkdirSync(join(folder, 'assets'));
  write('index.html', '<p>Hello');
  write('_headers', '/*\n  X-A: b\n');
  write('assets/a-1.js', 'a');
});
afterEach(() => rmSync(folder, { recursive: true }));

/** What the worker knows: its version and its files. */
async function known(source?: string) {
  await writeWorker(folder, source);
  const code = readFileSync(join(folder, 'sw.js'), 'utf8');
  return new Function(`${code.split('\n// The worker')[0]}; return { VERSION, FILES };`)() as {
    VERSION: string;
    FILES: Record<string, string>;
  };
}

test('every file of the app is on the list with its hash, also in folders', async () => {
  const { FILES } = await known();
  expect(FILES).toEqual({
    '/': expect.stringMatching(/^sha256-.{44}$/),
    // `printf a | openssl dgst -sha256 -binary | base64`
    '/assets/a-1.js': 'sha256-ypeBEsobvcr6wjGzmiPcTaeG7/gUfE5yuYB3ha/uSLs=',
  });
});

test('the same files give the same version, and any change gives another', async () => {
  const { VERSION } = await known();
  expect((await known()).VERSION).toBe(VERSION);
  const seen = new Set([VERSION]);
  const changes = {
    'index.html': '<p>Hallo',
    _headers: '/*\n  X-A: c\n',
    'assets/a-1.js': 'b',
    'new.txt': '',
  };
  for (const [path, text] of Object.entries(changes)) {
    write(path, text);
    seen.add((await known()).VERSION);
  }
  expect(seen.size).toBe(5);
});

test('another worker is another version, also with the same files', async () => {
  const before = await known();
  const source = `${folder}.ts`;
  writeFileSync(source, `${readFileSync('src/platform/service-worker.ts', 'utf8')}\nscope.name;`);
  const after = await known(source);
  rmSync(source);
  expect(after.FILES).toEqual(before.FILES);
  expect(after.VERSION).not.toBe(before.VERSION);
});

test('downloads and the page for them are not stored on every phone, and change no version', async () => {
  const { VERSION } = await known();
  mkdirSync(join(folder, 'downloads'));
  write('downloads/app.apk', 'big');
  write('get.html', 'get');
  const after = await known();
  expect(Object.keys(after.FILES)).toEqual(['/assets/a-1.js', '/']);
  expect(after.VERSION).toBe(VERSION);
});

test('a folder that was built before gives the same worker', async () => {
  const { VERSION } = await known();
  const copy = `${folder}-copy`;
  cpSync(folder, copy, { recursive: true });
  await writeWorker(copy);
  expect(readFileSync(join(copy, 'sw.js'), 'utf8')).toContain(VERSION);
  rmSync(copy, { recursive: true });
});
