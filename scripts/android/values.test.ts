import { expect, test } from 'vitest';
import { isRealAddress, valuesIn } from './values.ts';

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
