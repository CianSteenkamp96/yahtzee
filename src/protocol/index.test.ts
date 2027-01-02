import { expect, test } from 'vitest';
import { PROTOCOL, protocolOf } from './index.ts';

test('the answer of the server says which protocol it speaks', () => {
  expect(protocolOf({ protocol: PROTOCOL })).toBe(PROTOCOL);
  expect(protocolOf({ protocol: 7 })).toBe(7);
});

test('a newer server may say more, and that is skipped', () => {
  expect(protocolOf({ more: [1], protocol: 2 })).toBe(2);
});

test('anything else is no answer of a server', () => {
  const wrong = [null, undefined, 1, 'protocol', [], {}, [1]];
  const wrongNumbers = [0, -1, 1.5, '1', null, Number.NaN].map((protocol) => ({ protocol }));
  for (const data of [...wrong, ...wrongNumbers]) expect(protocolOf(data)).toBeNull();
});
