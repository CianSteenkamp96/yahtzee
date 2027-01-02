import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { PROTOCOL } from '../src/protocol/index.ts';
import { differences, headersIn, roomDifferences, roomsAreOn, waitFor } from './online.ts';

const HEADERS = '# Why\n/*\n  X-One: a b; c: d\n  X-Two: e\n';
const FILES: Record<string, string> = { '/': 'page', '/assets/a.js': 'code', '/sw.js': 'worker' };
let online: Record<string, string>;
let sent: Record<string, string>;
let folder = '';
let address = '';
/** The worker starts to come, and then nothing more. */
let isHanging = false;
const server = createServer((request, response) => {
  if (isHanging && request.url === '/sw.js') return void response.writeHead(200, sent).write('w');
  const text = online[request.url ?? ''];
  response.writeHead(text === undefined ? 404 : 200, sent).end(text);
});

beforeEach(async () => {
  isHanging = false;
  online = { ...FILES };
  sent = { 'x-one': 'a b; c: d', 'x-two': 'e', 'x-more': 'f' };
  folder = mkdtempSync(join(tmpdir(), 'online-'));
  mkdirSync(join(folder, 'assets'));
  writeFileSync(join(folder, '_headers'), HEADERS);
  for (const [path, text] of Object.entries(FILES)) {
    writeFileSync(join(folder, path === '/' ? 'index.html' : path), text);
  }
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
  rmSync(folder, { recursive: true });
});

test('the headers are read as Cloudflare reads them', () => {
  expect(headersIn(HEADERS)).toEqual({ 'x-one': 'a b; c: d', 'x-two': 'e' });
  // Another rule would hold for some files only, which this does not know.
  expect(() => headersIn(`${HEADERS}/assets/*\n  X-Three: f\n`)).toThrow('/assets/*');
});

test('what is online is right only with every file and every header', async () => {
  expect(await differences(folder, address)).toEqual([]);
  online['/assets/a.js'] = 'old code';
  delete online['/sw.js'];
  expect(await differences(folder, address)).toEqual([
    '/assets/a.js is another file',
    '/sw.js gives 404',
  ]);
  online = { ...FILES };
  sent = { 'x-one': 'a b', 'x-two': 'e' };
  expect(await differences(folder, address)).toEqual([
    '/assets/a.js has another x-one',
    '/ has another x-one',
    '/sw.js has another x-one',
  ]);
});

test('an address that does not answer is a difference, not a crash', async () => {
  const gone = await differences(folder, 'http://127.0.0.1:1');
  expect(gone).toHaveLength(3);
  expect(gone[0]).toBe('/assets/a.js does not answer');
});

test('a file that never comes is a difference too', async () => {
  isHanging = true;
  expect(await differences(folder, address, 100)).toEqual(['/sw.js does not answer']);
});

test('a new version may take a while to come online, but not for ever', async () => {
  let time = 1000;
  const now = () => time;
  const pause = async (ms: number) => {
    time += ms;
  };
  const answers = [['a'], ['b'], []];
  expect(await waitFor(async () => answers.shift() ?? ['gone'], now, pause)).toEqual([]);
  expect(answers).toEqual([]);
  time = 1000;
  let asked = 0;
  // Each look takes ten seconds, because something does not answer.
  const never = async () => {
    time += 10_000;
    return [`wrong ${++asked}`];
  };
  expect(await waitFor(never, now, pause)).toEqual(['wrong 9']);
  // Two minutes, and the look that was going on.
  expect(time).toBeLessThanOrEqual(1000 + 130_000);
});

test('the rooms are right only with the protocol of this commit, and a 404 with every header', async () => {
  online['/rooms/hello'] = JSON.stringify({ protocol: PROTOCOL });
  expect(await roomDifferences(folder, address, true)).toEqual([]);
  online['/rooms/hello'] = JSON.stringify({ protocol: PROTOCOL + 1 });
  expect(await roomDifferences(folder, address, true)).toEqual([
    '/rooms/hello speaks another protocol',
  ]);
  online['/rooms/hello'] = 'Too many requests';
  expect(await roomDifferences(folder, address, true)).toEqual([
    '/rooms/hello speaks another protocol',
  ]);
  delete online['/rooms/hello'];
  expect(await roomDifferences(folder, address, true)).toEqual(['/rooms/hello gives 404, not 200']);
  expect(await roomDifferences(folder, address, false)).toEqual([]);
  online['/nothing'] = 'a page';
  expect(await roomDifferences(folder, address, false)).toEqual(['/nothing gives 200, not 404']);
  delete online['/nothing'];
  sent = { 'x-one': 'a b; c: d' };
  expect(await roomDifferences(folder, address, false)).toEqual([
    '/nothing has another x-two',
    '/rooms/hello has another x-two',
  ]);
  expect(await roomDifferences(folder, 'http://127.0.0.1:1', true)).toEqual([
    '/nothing does not answer',
    '/rooms/hello does not answer',
  ]);
});

test('the settings say if there have to be rooms', () => {
  expect(roomsAreOn('{ "vars": { "ROOMS": "on" } }')).toBe(true);
  expect(roomsAreOn('{\n  // Why\n  "vars": { "ROOMS": "off" }\n}')).toBe(false);
  // Anything else is a mistake, and would leave the check without a meaning.
  expect(() => roomsAreOn('{ "vars": { "ROOMS": "On" } }')).toThrow('ROOMS');
  expect(() => roomsAreOn('{}')).toThrow('ROOMS');
});
