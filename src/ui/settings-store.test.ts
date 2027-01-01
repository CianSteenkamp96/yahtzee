import { describe, expect, test } from 'vitest';
import { DEFAULT_SETTINGS } from './settings.ts';
import { settingsIn } from './settings-store.ts';
import { THEME_IDS, THEMES } from './themes.ts';

function device(text: string | null = null) {
  const kept = { text };
  const storage = {
    getItem: () => kept.text,
    setItem(_: string, value: string) {
      kept.text = value;
    },
  };
  return { kept, settings: settingsIn(() => storage) };
}
const readFrom = (stored: unknown) => device(JSON.stringify(stored)).settings.read();

const CHOSEN = {
  theme: 'night',
  dice: { colour: 'blue', material: 'glass' },
  oneTap: true,
  sound: 'felt',
  rollLength: 'long',
  vibrate: false,
  shake: true,
} as const;

test('what someone chose is there the next time, with a version', () => {
  const { kept, settings } = device();
  expect(settings.read()).toEqual(DEFAULT_SETTINGS);
  expect(settings.keep(CHOSEN)).toBe(true);
  expect(settings.read()).toEqual(CHOSEN);
  expect(JSON.parse(kept.text ?? '').version).toBe(1);
});

test.each(['', '{', 'null', '[]', '7', '"night"'])('broken settings %s are as new', (text) => {
  const { settings } = device(text);
  expect(settings.read()).toEqual(DEFAULT_SETTINGS);
  settings.keep({ oneTap: true });
  expect(settings.read()).toEqual({ ...DEFAULT_SETTINGS, oneTap: true });
});

describe('one field that is unknown does not take the others with it:', () => {
  test.each([
    ['a theme that does not exist', 'neon'],
    ['a word that every object knows', 'toString'],
    ['no text', 4],
  ])('%s gives the first theme', (_, theme) => {
    expect(readFrom({ ...CHOSEN, theme })).toEqual({ ...CHOSEN, theme: 'ember' });
  });

  test.each([
    { colour: 'gold', material: 'glass' },
    { colour: 'blue', material: 'silk' },
    { colour: 'toString', material: 'constructor' },
    { colour: 'blue' },
    'blue',
    null,
  ])('dice like %j follow the theme', (dice) => {
    expect(readFrom({ ...CHOSEN, dice })).toEqual({ ...CHOSEN, dice: 'theme' });
  });

  test.each(['trumpet', 'toString', '', 3, null])('the sound %s is the wooden table', (sound) => {
    expect(readFrom({ ...CHOSEN, sound })).toEqual({ ...CHOSEN, sound: 'wood' });
  });

  test.each(['slow', 'toString', '', 2500, null])(
    'dice that roll %s take the usual time',
    (rollLength) => {
      expect(readFrom({ ...CHOSEN, rollLength })).toEqual({
        ...CHOSEN,
        rollLength: DEFAULT_SETTINGS.rollLength,
      });
    },
  );

  test.each(['oneTap', 'vibrate', 'shake'] as const)('%s that is no yes or no', (name) => {
    expect(readFrom({ ...CHOSEN, [name]: 'yes' })).toEqual({
      ...CHOSEN,
      [name]: DEFAULT_SETTINGS[name],
    });
  });
});

test('settings from before there were sounds keep what they say, and get the rest as new', () => {
  const older = { version: 1, theme: 'night', dice: 'theme', oneTap: true };
  expect(readFrom(older)).toEqual({ ...DEFAULT_SETTINGS, theme: 'night', oneTap: true });
  expect(DEFAULT_SETTINGS).toMatchObject({
    sound: 'wood',
    rollLength: 'longer',
    vibrate: true,
    shake: false,
  });
});

test('the time that dice roll stays when something else changes', () => {
  const { settings } = device(JSON.stringify(CHOSEN));
  settings.keep({ sound: 'glass' });
  expect(settings.read()).toEqual({ ...CHOSEN, sound: 'glass' });
  settings.keep({ rollLength: 'short' });
  expect(settings.read()).toEqual({ ...CHOSEN, sound: 'glass', rollLength: 'short' });
});

test('a theme of a look that this version does not have gives the first theme', () => {
  for (const theme of Object.keys(THEMES)) {
    const isThere = THEME_IDS.some((id) => id === theme);
    expect(readFrom({ theme }).theme).toBe(isThere ? theme : 'ember');
  }
});

test('what a newer version added stays when something else changes', () => {
  const newer = { ...CHOSEN, version: 3, theme: 'neon', music: 'jazz' };
  const { kept, settings } = device(JSON.stringify(newer));
  expect(settings.read().theme).toBe('ember');
  settings.keep({ oneTap: false });
  expect(JSON.parse(kept.text ?? '')).toEqual({ ...newer, oneTap: false });
});

test('two tabs do not undo what the other one changed', () => {
  const { settings } = device();
  // Both read at the start, and keep only what they change.
  settings.read();
  settings.keep({ theme: 'citrus' });
  settings.keep({ oneTap: true });
  expect(settings.read()).toEqual({ ...DEFAULT_SETTINGS, theme: 'citrus', oneTap: true });
});

test('without a storage the app still has settings, and says that they are not kept', () => {
  const blocked = settingsIn(() => {
    throw new Error('Blocked');
  });
  expect(blocked.read()).toEqual(DEFAULT_SETTINGS);
  expect(blocked.keep({ oneTap: true })).toBe(false);
  const full = settingsIn(() => ({
    getItem: () => null,
    setItem() {
      throw new Error('Full');
    },
  }));
  expect(full.keep({ oneTap: true })).toBe(false);
});
