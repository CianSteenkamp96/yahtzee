import { describe, expect, test } from 'vitest';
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

  test('faces of wood and marble differ, and a face always looks the same', () => {
    for (const material of ['wooden', 'marble'] as const) {
      const faces = Array.from({ length: 12 }, (_, variant) =>
        JSON.stringify(drawFace({ colour: 'white', material }, variant)),
      );
      expect(new Set(faces).size).toBe(material === 'marble' ? 12 : 4);
      expect(JSON.stringify(drawFace({ colour: 'white', material }, 3))).toBe(faces[3]);
    }
  });
});
