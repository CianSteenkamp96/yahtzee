import type { Setup } from '../session/index.ts';
import type { DiceSkin, RollLength } from './dice/index.ts';
import type { Sound } from './sounds/sets.ts';
import type { LoungeTheme, ThemeId } from './themes.ts';
import { THEMES } from './themes.ts';

/** What was changed for the next game. `changedSetup` tells if it still counts. See decision 0010. */
export type NextGame = {
  /** The `id` of the game that was the last one then, or `null` before the first. */
  readonly after: string | null;
  readonly setup: Setup;
};

/** What someone likes. `settings-store.ts` keeps it. */
export type Settings = {
  readonly theme: ThemeId;
  /** `theme` follows the theme, also when that changes. */
  readonly dice: 'theme' | DiceSkin;
  /** Score with the first tap on a row, without the button. */
  readonly oneTap: boolean;
  /** What a throw sounds like. */
  readonly sound: Sound;
  /** How long the dice roll when a person throws. Bots always take the short time. */
  readonly rollLength: RollLength;
  /** For a throw of a person. Also kept on a device that cannot do it, as is `shake`. */
  readonly vibrate: boolean;
  /** Shaking the phone rolls. */
  readonly shake: boolean;
  /** `null` if nobody changed anything. */
  readonly nextGame: NextGame | null;
};

export const DEFAULT_SETTINGS: Settings = {
  theme: 'ember',
  dice: 'theme',
  oneTap: false,
  sound: 'wood',
  rollLength: 'longer',
  vibrate: true,
  shake: false,
  nextGame: null,
};

export const skinOf = ({ theme, dice }: Pick<Settings, 'theme' | 'dice'>): DiceSkin =>
  dice === 'theme' ? THEMES[theme].dice : dice;

const FONTS = { studio: '"Geist Variable"', lounge: '"Outfit Variable"' };

/** The colours of the theme for the style sheets, and the font of its look. */
export function coloursOf({ theme }: Pick<Settings, 'theme'>): Record<string, string> {
  const colours = THEMES[theme];
  const { floor, shadow, mark, paper, ink, softInk, line, worth, onWorth } = colours;
  return {
    '--font': FONTS[colours.look],
    '--floor-top': floor[0],
    '--floor-end': floor[1],
    '--die-shadow': shadow,
    '--die-mark': mark,
    '--paper': paper,
    '--ink': ink,
    '--soft-ink': softInk,
    '--line': line,
    '--worth': worth,
    '--on-worth': onWorth,
    ...(colours.look === 'lounge' && loungeColours(colours)),
  };
}

const loungeColours = ({ ground, rim, button, edge }: LoungeTheme) => ({
  '--ground-light': ground[0],
  '--ground-dark': ground[1],
  '--rim-light': rim[0],
  '--rim-dark': rim[1],
  '--rim-end': rim[2],
  '--button-top': button[0],
  '--button-end': button[1],
  '--edge': edge,
});
