import { generateKeyPairSync } from 'node:crypto';
import { expect, test } from 'vitest';
import { isRealAddress, notReal, valuesIn } from './values.ts';

test('an address that everyone can reach is real', () => {
  expect(isRealAddress('https://dice.example.com/')).toBe(true);
  expect(isRealAddress('https://example.com/dice/')).toBe(true);
});

test.each([
  '',
  'dice.example.com',
  'https://dice.test/',
  'http://dice.example.com/',
  'https://127.0.0.1:8443/',
  'https://10.0.2.2/',
  'https://localhost/',
  // The name of a file comes right behind it.
  'https://dice.example.com',
  'https://dice.example.com/app',
  'https://dice.example.com/?from=/',
  'https://dice.example.com/#/',
  'https://someone@dice.example.com/',
])('%s is not real', (address) => {
  expect(isRealAddress(address)).toBe(false);
});

test('both addresses are read from their own place', () => {
  const { page, updateAddress } = valuesIn('.');
  // It has no `/` at its end.
  expect(isRealAddress(`${page}/`)).toBe(true);
  expect(updateAddress).toMatch(/^https:\/\/.*\/$/);
});

const keyOf = (type: 'ec' | 'rsa', options: object) =>
  generateKeyPairSync(type as 'ec', options as { namedCurve: string })
    .publicKey.export({ type: 'spki', format: 'der' })
    .toString('base64');
const good = {
  id: 'com.example.dice',
  updateAddress: 'https://dice.example.com/',
  updateKey: keyOf('ec', { namedCurve: 'P-256' }),
  appKey: 'ab'.repeat(32),
  page: 'https://play.example.com',
};

test('what is filled in well is real', () => {
  expect(notReal(good)).toEqual([]);
});

test.each([
  ['appId', { id: 'com.example.dice.test' }],
  ['appId', { id: '' }],
  ['updateAddress', { updateAddress: 'https://dice.test/' }],
  ['updateAddress', { updateAddress: '' }],
  ['homepage', { page: 'https://play.test' }],
  ['homepage', { page: '' }],
  ['updateKey', { updateKey: '' }],
  ['updateKey', { updateKey: Buffer.from('not a key').toString('base64') }],
  ['updateKey', { updateKey: keyOf('ec', { namedCurve: 'P-384' }) }],
  ['updateKey', { updateKey: keyOf('rsa', { modulusLength: 2048 }) }],
  ['appKey', { appKey: '' }],
])('%s is not real: %o', (name, other) => {
  const problems = notReal({ ...good, ...other });
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain(name);
});

test('before the first release none of these is real, and after it all of them are', () => {
  const missing = notReal(valuesIn('.')).map((problem) => problem.split(' ')[0]);
  const all = ['appId', 'updateAddress', 'updateKey', 'appKey'];
  const say =
    'Fill in all four in android/gradle.properties in the same change, see docs/releasing.md';
  expect(missing, say).toEqual(missing.length === 0 ? [] : all);
});
