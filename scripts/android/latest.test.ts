import { generateKeyPairSync, sign } from 'node:crypto';
import { expect, test } from 'vitest';
import { itemOf, linesOf, readList, stepProblem, stepsAfter } from './latest.ts';

const newKey = () => generateKeyPairSync('ec', { namedCurve: 'P-256' });
const ours = newKey();
const publicHalf = ours.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const ID = 'one.two.test';
const list = {
  version: '2.1.4',
  side: 3,
  android: 27,
  before: '2.1.3',
  web: itemOf('2.1.4.zip', Buffer.from('web')),
  apk: itemOf('2.1.4.apk', Buffer.from('app')),
};
const signed = (lines: string, key = ours) =>
  Buffer.from(`${sign('sha256', Buffer.from(lines), key.privateKey).toString('base64')}\n${lines}`);
const good = linesOf(list, ID, 'abc');

test('what was signed is read back', () => {
  expect(readList(signed(good), ID, publicHalf)).toEqual(list);
  const first = { ...list, before: null };
  expect(readList(signed(linesOf(first, ID, 'abc')), ID, publicHalf)).toEqual(first);
});

test('a list with another key, a changed byte or for another app is refused', () => {
  expect(() => readList(signed(good, newKey()), ID, publicHalf)).toThrow('not signed');
  const changed = signed(good);
  changed.write('9', changed.indexOf('version=') + 8);
  expect(() => readList(changed, ID, publicHalf)).toThrow('not signed');
  expect(() => readList(signed(good), 'one.three', publicHalf)).toThrow('another app');
  for (const file of ['', 'nothing', '\n', '<html>\n</html>\n']) {
    expect(() => readList(Buffer.from(file), ID, publicHalf)).toThrow('not signed');
  }
  const long = signed(`${good}${'x'.repeat(4000)}=1\n`);
  expect(() => readList(long, ID, publicHalf)).toThrow('not signed');
});

test('a list that misses something is refused, also when it is signed', () => {
  for (const name of ['version', 'side', 'web', 'apk']) {
    const lines = good.replace(new RegExp(`^${name}=.*\n`, 'm'), '');
    expect(() => readList(signed(lines), ID, publicHalf)).toThrow(`strange ${name}`);
  }
});

test('the next version is exactly one step higher', () => {
  expect(stepsAfter('2.1.3')).toEqual(['2.1.4', '2.2.0', '3.0.0']);
  // No part goes past 999, or the version code would be that of another version.
  expect(stepsAfter('2.1.999')).toEqual(['2.2.0', '3.0.0']);
  for (const version of ['2.1.4', '2.2.0', '3.0.0'])
    expect(stepProblem(version, ['2.1.3'])).toBeNull();
  for (const version of [
    '2.1.3',
    '2.1.2',
    '2.1.5',
    '2.2.1',
    '3.1.0',
    '4.0.0',
    '2.1',
    '2.1.4-beta',
  ]) {
    expect(stepProblem(version, ['2.1.3'])).not.toBeNull();
  }
});

test('a number that may have been online is never used again', () => {
  // 2.1.4 was on its way when something failed, and 2.1.3 is online.
  expect(stepProblem('2.1.4', ['2.1.3', '2.1.4', '2.0.10'])).toContain('After 2.1.4 comes 2.1.5');
  expect(stepProblem('2.1.5', ['2.1.3', '2.1.4'])).toBeNull();
  expect(stepProblem('2.0.0', [])).toBeNull();
});
