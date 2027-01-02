/** Makes the service worker of a built app: the list of its files, and the code that keeps them. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { transformWithOxc } from 'vite';
import { pathsIn } from './paths.ts';

const SOURCE = new URL('../src/platform/service-worker.ts', import.meta.url);
/** Not the worker itself, and not the page to get the app, which is no part of it. */
const NOT_STORED = /^\/(get\.html$|assets\/get-|sw\.js$)/;
/** The server uses it and never gives it. A page that is stored keeps its headers, so they count too. */
const HEADERS = '/_headers';

const hashOf = (data: Uint8Array) => createHash('sha256').update(data).digest('base64');

/** Writes `sw.js`. Any change in any file, or in the worker itself, gives another version. */
export async function writeWorker(folder: string, source: URL | string = SOURCE): Promise<void> {
  const hashes = pathsIn(folder)
    .filter((path) => !NOT_STORED.test(path))
    .map((path) => [path, `sha256-${hashOf(readFileSync(join(folder, path)))}`]);
  const files = hashes
    .filter(([path]) => path !== HEADERS)
    .map(([path, hash]) => [path === '/index.html' ? '/' : path, hash]);
  const { code } = await transformWithOxc(readFileSync(source, 'utf8'), 'service-worker.ts');
  const version = hashOf(Buffer.from(JSON.stringify(hashes) + code)).replace(/\W/g, '');
  const top = [
    `const VERSION = ${JSON.stringify(version.slice(0, 12))};`,
    `const FILES = ${JSON.stringify(Object.fromEntries(files), null, 2)};`,
    '// The worker',
  ];
  writeFileSync(join(folder, 'sw.js'), `${top.join('\n')}\n${code}`);
}
