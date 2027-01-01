import { describe, expect, test } from 'vitest';
import { contrast } from './testing.ts';
import type { LoungeTheme, Theme } from './themes.ts';
import { THEMES } from './themes.ts';

type Pair = readonly [text: string, ground: string];
const atLeast = (least: number, pairs: readonly Pair[]) => {
  for (const [text, ground] of pairs) {
    expect(contrast(text, ground), `${text} on ${ground}`).toBeGreaterThanOrEqual(least);
  }
};

describe.each(Object.entries(THEMES as Record<string, Theme>))('the theme %s', (_, theme) => {
  const { paper, ink, softInk, worth, onWorth, mark, floor } = theme;
  test('has text that is easy to read everywhere', () => {
    atLeast(4.5, [
      [ink, paper],
      [softInk, paper],
      [onWorth, worth],
      [mark, floor[0]],
      [mark, floor[1]],
    ]);
  });
  test('has a big button that stands out from the floor', () => {
    atLeast(3, [
      [ink, floor[0]],
      [ink, floor[1]],
    ]);
  });
});

const lounge = Object.entries(THEMES).flatMap(([name, theme]): [string, LoungeTheme][] =>
  theme.look === 'lounge' ? [[name, theme]] : [],
);
describe.each(lounge)('the Lounge theme %s', (_, theme) => {
  const { paper, ink, softInk, worth, onWorth, floor, ground, button, edge } = theme;
  test('has text that is easy to read around the tray, in it and on the button', () => {
    for (const behind of [...ground, ...floor]) {
      atLeast(4.5, [
        [ink, behind],
        [softInk, behind],
      ]);
    }
    for (const behind of button) atLeast(4.5, [[onWorth, behind]]);
  });
  test('has edges, a button, good rows and a keyboard focus that stand out', () => {
    atLeast(3, [
      // The edge is only at the bottom, where the ground is dark.
      [edge, paper],
      [edge, ground[1]],
      [button[1], paper],
      [worth, ground[0]],
      [ink, ground[0]],
    ]);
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
