import { describe, expect, test } from 'vitest';
import { contrast } from './testing.ts';
import { THEMES } from './themes.ts';

describe('themes', () => {
  test('there are five for Studio and four for Lounge', () => {
    const named = (look: string) =>
      Object.entries(THEMES).flatMap(([id, theme]) => (theme.look === look ? [id] : []));
    expect(named('studio')).toEqual(['ember', 'cobalt', 'citrus', 'blush', 'night']);
    expect(named('lounge')).toEqual(['wine', 'felt', 'ocean', 'smoke']);
  });

  test.each(Object.entries(THEMES))(
    'the mark of a held die stands out from the floor in %s',
    (_, theme) => {
      for (const part of theme.floor) {
        expect(contrast(theme.mark, part)).toBeGreaterThanOrEqual(3);
      }
    },
  );
});
