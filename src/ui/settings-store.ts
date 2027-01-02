import { isSetup } from '../session/index.ts';
import { DICE_COLOURS, DICE_MATERIALS, ROLL_LENGTHS } from './dice/index.ts';
import type { NextGame, Settings } from './settings.ts';
import { DEFAULT_SETTINGS } from './settings.ts';
import { SOUNDS } from './sounds/sets.ts';
import { THEME_IDS } from './themes.ts';

/** Not the name of the app, because that may change. See decision 0003. */
const KEY = 'settings';
/** A field never changes its meaning, so every version can read what it knows from any other. */
const VERSION = 1;

type Fields = { readonly [name: string]: unknown };

const fieldsOf = (value: unknown): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Fields) : {};

function parse(text: string | null): Fields {
  try {
    return fieldsOf(JSON.parse(text ?? ''));
  } catch {
    return {};
  }
}

const yesOrNo = (value: unknown, otherwise: boolean) =>
  typeof value === 'boolean' ? value : otherwise;

function nextGameIn(value: unknown): NextGame | null {
  const { after, setup } = fieldsOf(value);
  const isAfter = after === null || typeof after === 'string';
  return isAfter && isSetup(setup) ? { after, setup } : null;
}

/** Each field by itself, so one that is broken or unknown does not take the others with it. */
function read(fields: Fields): Settings {
  const { theme, dice, oneTap, sound, rollLength, vibrate, shake, nextGame } = fields;
  const { colour, material } = fieldsOf(dice);
  const known = {
    theme: THEME_IDS.find((id) => id === theme),
    colour: DICE_COLOURS.find((name) => name === colour),
    material: DICE_MATERIALS.find((name) => name === material),
  };
  return {
    theme: known.theme ?? DEFAULT_SETTINGS.theme,
    dice:
      known.colour && known.material
        ? { colour: known.colour, material: known.material }
        : DEFAULT_SETTINGS.dice,
    oneTap: yesOrNo(oneTap, DEFAULT_SETTINGS.oneTap),
    sound: SOUNDS.find((name) => name === sound) ?? DEFAULT_SETTINGS.sound,
    rollLength: ROLL_LENGTHS.find((name) => name === rollLength) ?? DEFAULT_SETTINGS.rollLength,
    vibrate: yesOrNo(vibrate, DEFAULT_SETTINGS.vibrate),
    shake: yesOrNo(shake, DEFAULT_SETTINGS.shake),
    nextGame: nextGameIn(nextGame) ?? DEFAULT_SETTINGS.nextGame,
  };
}

export type SettingsStore = {
  read(): Settings;
  /** Keeps only what changed. `false` if that does not work. */
  keep(change: Partial<Settings>): boolean;
};

/** Where settings are kept. See the decision about menus. `storage` may throw, also when it is only asked for. */
export const settingsIn = (storage: () => Pick<Storage, 'getItem' | 'setItem'>): SettingsStore => ({
  read() {
    try {
      return read(parse(storage().getItem(KEY)));
    } catch {
      return DEFAULT_SETTINGS;
    }
  },
  keep(change) {
    try {
      // From the storage again, because another tab or a newer version may have put more there.
      const all = { version: VERSION, ...parse(storage().getItem(KEY)), ...change };
      storage().setItem(KEY, JSON.stringify(all));
      return true;
    } catch {
      return false;
    }
  },
});
