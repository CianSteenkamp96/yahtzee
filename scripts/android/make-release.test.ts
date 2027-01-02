import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { itemOf, linesOf } from './latest.ts';
import { lookBefore, putOnline } from './make-release.ts';
import { makeSite, type Place } from './site.ts';

const root = mkdtempSync(join(tmpdir(), 'make-release-'));
afterAll(() => rmSync(root, { recursive: true }));
let folder = '';
let released = '';
beforeEach(() => {
  folder = mkdtempSync(join(root, 'one-'));
  released = join(folder, 'released');
  for (const name of ['released', 'before']) mkdirSync(join(folder, name));
});

const keys = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const values = {
  id: 'one.two.test',
  updateKey: keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
};
/** What is online with version 2.0.0, on Android side 2. */
const listed = {
  ...{ version: '2.0.0', side: 2, android: 27, before: null },
  web: itemOf('2.0.0.zip', Buffer.from('old web')),
  apk: itemOf('2.0.0.apk', Buffer.from('old app')),
};
const lines = linesOf(listed, values.id, 'abc');
const signature = sign('sha256', Buffer.from(lines), keys.privateKey).toString('base64');
const OLD = {
  latest: `${signature}\n${lines}`,
  'app.apk': 'old app',
  '2.0.0.zip': 'old web',
  '2.0.0.apk': 'old app',
};
/** A site in memory. `puts` has the files of each upload. */
function placeWith(files: Record<string, string>) {
  let online = files;
  const puts: Record<string, string>[] = [];
  const looked: string[] = [];
  const place: Place = {
    async look(name) {
      looked.push(name);
      const text = online[name];
      return text === undefined ? null : { bytes: Buffer.from(text) };
    },
    async put(site) {
      const at = join(site, 'files');
      online = Object.fromEntries(
        readdirSync(at).map((name) => [name, readFileSync(join(at, name), 'utf8')]),
      );
      puts.push(online);
    },
  };
  return { place, puts, looked };
}

const look = (
  version: string,
  { side = 2, isFirst = false, files = OLD as Record<string, string> } = {},
) => {
  const { place, looked } = placeWith(files);
  const to = join(folder, 'before');
  return lookBefore({ place, values, wanted: { version, side }, released, isFirst, to }).then(
    (found) => ({ ...found, looked }),
  );
};

test('the next version comes after what is online, and keeps that as it is', async () => {
  const { before, changing, files, looked } = await look('2.0.1');
  expect(before).toEqual(listed);
  const textOf = (paths: object) =>
    Object.entries(paths).map(([name, path]) => [name, readFileSync(path, 'utf8')]);
  expect(Object.fromEntries([...textOf(files), ...textOf(changing)])).toEqual(OLD);
  // What goes online again is what was verified, and not what came at a second look.
  expect(looked.filter((name) => name === 'latest')).toHaveLength(1);
});

test('a version that is not one step higher stops, also when it was online only for a moment', async () => {
  for (const version of ['2.0.0', '1.9.9', '2.0.2']) {
    await expect(look(version)).rejects.toThrow('After 2.0.0 comes');
  }
  writeFileSync(join(released, '2.0.1.apk'), '');
  await expect(look('2.0.1')).rejects.toThrow('After 2.0.1 comes');
  expect((await look('2.0.2')).kept).toEqual(['2.0.1']);
  // Also when everything online is gone.
  await expect(look('2.0.1', { isFirst: true, files: {} })).rejects.toThrow('After 2.0.1 comes');
});

test('an Android side that is lower than online stops', async () => {
  await expect(look('2.0.1', { side: 1 })).rejects.toThrow('The Android side is number 1');
  await expect(look('2.0.1', { side: 3 })).resolves.toMatchObject({ before: listed });
});

test('only the very first version goes without a list, and only when we say so', async () => {
  await expect(look('2.0.0', { files: {} })).rejects.toThrow('add --first');
  await expect(look('2.0.1', { isFirst: true })).rejects.toThrow('not the first');
  expect(await look('2.0.0', { isFirst: true, files: {} })).toMatchObject({
    ...{ before: null, files: {}, changing: {} },
  });
});

test('a list that we did not sign, and files that are not what it says, stop', async () => {
  const changed = OLD.latest.replace('side=2', 'side=1');
  await expect(look('2.0.1', { files: { ...OLD, latest: changed } })).rejects.toThrow('not signed');
  await expect(look('2.0.1', { files: { ...OLD, '2.0.0.apk': 'other' } })).rejects.toThrow(
    '2.0.0.apk',
  );
});

/** Two sites as a release makes them. */
function put(isYes: boolean, breaks?: (online: Record<string, string>) => void) {
  const file = (text: string) => {
    const path = join(folder, text.replace(' ', '-'));
    writeFileSync(path, text);
    return path;
  };
  const both = { '2.0.1.apk': file('new app'), '2.0.1.zip': file('new web') };
  const [first, second] = [join(folder, 'first'), join(folder, 'second')];
  makeSite(first, { ...both, latest: file('old list'), 'app.apk': file('old app') }, {});
  makeSite(second, { ...both, latest: file('new list'), 'app.apk': file('new app') }, {});
  const { place, puts } = placeWith({});
  const result = putOnline({
    place: {
      ...place,
      async put(site) {
        await place.put(site);
        breaks?.(puts.at(-1) ?? {});
      },
    },
    ...{ version: '2.0.1', signed: both['2.0.1.apk'], released, first, second },
    isYes: async () => {
      expect(puts).toEqual([]);
      return isYes;
    },
    wait: (again) => again(),
  });
  return { result, puts };
}

test('without a yes nothing goes online, and the number is not used up', async () => {
  const { result, puts } = put(false);
  expect(await result).toBe(false);
  expect(puts).toEqual([]);
  expect(readdirSync(released)).toEqual([]);
});

test('after a yes the files go first and then the list, and we keep the APK', async () => {
  const { result, puts } = put(true);
  expect(await result).toBe(true);
  const files = { '2.0.1.apk': 'new app', '2.0.1.zip': 'new web' };
  expect(puts).toMatchObject([
    { ...files, latest: 'old list', 'app.apk': 'old app' },
    { ...files, latest: 'new list', 'app.apk': 'new app' },
  ]);
  expect(readFileSync(join(released, '2.0.1.apk'), 'utf8')).toBe('new app');
});

test('the list stays away when the files are not online as we made them', async () => {
  const { result, puts } = put(true, (online) => {
    online['2.0.1.zip'] = 'other';
  });
  await expect(result).rejects.toThrow('2.0.1.zip is missing or another file');
  expect(puts).toHaveLength(1);
  // So nobody can have it, and the same number can try again.
  expect(readdirSync(released)).toEqual([]);
});

test('once the list went up the number is used up, also when something is wrong', async () => {
  const { result } = put(true, (online) => {
    if (online.latest === 'new list') online.latest = 'other';
  });
  await expect(result).rejects.toThrow('latest is missing or another file');
  expect(readdirSync(released)).toEqual(['2.0.1.apk']);
});
