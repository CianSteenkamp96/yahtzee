import { describe, expect, test } from 'vitest';
import { FINGERPRINT } from '../src/bots/table.ts';
import { unpack } from '../src/bots/table-shape.ts';
import { filesBehindTable, fingerprint } from './bot-table/fingerprint.ts';
import { pack } from './bot-table/pack.ts';

describe('the table of the hard bot', () => {
  test('was made with the rules and the script as they are now', () => {
    const advice = 'Run `node scripts/bot-table.ts`, also after a change to a comment';
    expect(FINGERPRINT, advice).toBe(fingerprint());
  });

  test('depends on the rules and on what the bots share with the script', () => {
    const files = filesBehindTable().map((file) => file.replace(/^.*?\/(?=src\/|scripts\/)/, ''));
    expect(files).toEqual(
      expect.arrayContaining([
        'scripts/bot-table.ts',
        'scripts/bot-table/solve.ts',
        'scripts/bot-table/squeeze.ts',
        'src/bots/dice-sets.ts',
        'src/bots/look-ahead.ts',
        'src/bots/table-shape.ts',
        'src/game/card.ts',
        'src/game/rows.ts',
      ]),
    );
    expect(files).not.toContain('src/bots/table.ts');
  });

  test('comes out of its text as it went in', () => {
    const numbers = Int16Array.from([0, 1, -1, 300, -300, 12_000, -12_000, 0]);
    expect(unpack(pack(numbers))).toEqual(numbers);
    expect(() => pack(Int16Array.from([-32_768, 32_767]))).toThrow(RangeError);
  });
});
