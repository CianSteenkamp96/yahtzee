import { describe, expect, test } from 'vitest';
import { contrast } from './testing.ts';
import type { StudioTheme, Theme } from './themes.ts';
import { THEMES } from './themes.ts';

const studio = Object.entries(THEMES as Record<string, Theme | StudioTheme>).flatMap(
  ([name, theme]) => ('paper' in theme ? [[name, theme] as const] : []),
);

describe.each(studio)('the theme %s', (_, theme) => {
  const { paper, ink, softInk, worth, onWorth, mark, floor } = theme;
  test('has text that is easy to read everywhere', () => {
    const pairs = [
      [ink, paper],
      [softInk, paper],
      [onWorth, worth],
      [mark, floor[0]],
      [mark, floor[1]],
    ] as const;
    for (const [text, ground] of pairs) {
      expect(contrast(text, ground), `${text} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  test('has a big button that stands out from the floor', () => {
    for (const part of floor) expect(contrast(ink, part)).toBeGreaterThanOrEqual(3);
  });
});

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
