import { describe, expect, test } from 'vitest';
import { contrast } from '../testing.ts';
import { THEMES } from '../themes.ts';
import { DICE_COLOURS, DICE_MATERIALS, drawFace } from './skins.ts';

describe('dice skins', () => {
  test('there are the ten colours and six materials of the spec', () => {
    expect(DICE_COLOURS.join(', ')).toBe(
      'ivory, white, black, red, orange, yellow, green, blue, purple, pink',
    );
    expect(DICE_MATERIALS.join(', ')).toBe('matte, shiny, wooden, marble, carbon, glass');
  });

  test('every colour and material together looks different', () => {
    const drawings = DICE_COLOURS.flatMap((colour) =>
      DICE_MATERIALS.map((material) => JSON.stringify(drawFace({ colour, material }, 0))),
    );
    expect(new Set(drawings).size).toBe(60);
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
