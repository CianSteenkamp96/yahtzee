import { expect, test } from 'vitest';
import { isRealAddress, valuesIn } from './values.ts';

test('an address that everyone can reach is real', () => {
  expect(isRealAddress('https://dice.example.com/')).toBe(true);
});

test.each([
  '',
  'dice.example.com',
  'https://dice.test/',
  'http://dice.example.com/',
  'https://127.0.0.1:8443/',
  'https://10.0.2.2/',
  'https://localhost/',
])('%s is not real', (address) => {
  expect(isRealAddress(address)).toBe(false);
});

test('the page is there, and the Android app still has to come', () => {
  const values = valuesIn('.');
  expect(isRealAddress(values.page)).toBe(true);
  expect(isRealAddress(values.updateAddress)).toBe(false);
});
