import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { differences, headersIn, roomDifferences } from '../../scripts/online.ts';
import { PROTOCOL } from '../../src/protocol/index.ts';

/** The Worker with its rooms, on Cloudflare's own server on this computer. See decision 0018. */

const HEADERS = headersIn(readFileSync('dist/_headers', 'utf8'));
const ON = `http://127.0.0.1:${process.env.E2E_PORT ?? 4719}`;
/** The same with the switch `ROOMS` off: the way forward when a version with rooms is wrong. */
const OFF = `http://127.0.0.1:${Number(process.env.E2E_PORT ?? 4719) + 3000}`;

test.beforeEach(({ browserName: _ }, info) => {
  test.skip(info.project.name !== 'laptop', 'It is the same for every browser');
});

test('a room tells which protocol the server speaks', async ({ request }) => {
  const answer = await request.get(`${ON}/rooms/hello`);
  expect(answer.status()).toBe(200);
  expect(await answer.json()).toEqual({ protocol: PROTOCOL });
  expect(answer.headers()).toMatchObject({
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
});

test('everything else without a file is as if there were no rooms', async ({ request }) => {
  const paths = ['/nothing', '/rooms', '/rooms/', '/rooms/ABCDEF', '/rooms/hello/', '/Rooms/hello'];
  for (const path of [...paths, '/rooms/hello']) {
    const isHello = path === '/rooms/hello';
    const answer = await request.fetch(`${ON}${path}`, { method: isHello ? 'POST' : 'GET' });
    expect([path, answer.status()]).toEqual([path, 404]);
    expect(answer.headers()).toMatchObject(HEADERS);
    expect(await answer.text()).toBe('');
  }
});

test('with the switch off only the files are there, all of them', async ({ request }) => {
  const answer = await request.get(`${OFF}/rooms/hello`);
  expect(answer.status()).toBe(404);
  expect(answer.headers()).toMatchObject(HEADERS);
  expect(await differences('dist', OFF)).toEqual([]);
  expect(await roomDifferences('dist', OFF, false)).toEqual([]);
});

test('what is compared after publishing is right here too', async () => {
  expect(await differences('dist', ON)).toEqual([]);
  expect(await roomDifferences('dist', ON, true)).toEqual([]);
  // So it would notice when the switch and what is online are not the same.
  expect(await roomDifferences('dist', ON, false)).toEqual(['/rooms/hello gives 200, not 404']);
  expect(await roomDifferences('dist', OFF, true)).toEqual(['/rooms/hello gives 404, not 200']);
});
