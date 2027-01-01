import type { DiceSkin } from './dice/index.ts';
import type { StudioTheme, ThemeId } from './themes.ts';
import { THEMES } from './themes.ts';

/** What someone likes. Issue #8 lets them choose, and keeps it. */
export type Settings = {
  readonly theme: ThemeId;
  /** `theme` follows the theme, also when that changes. */
  readonly dice: 'theme' | DiceSkin;
  /** Score with the first tap on a row, without the button. */
  readonly oneTap: boolean;
};

export const DEFAULT_SETTINGS: Settings = { theme: 'ember', dice: 'theme', oneTap: false };

export const skinOf = ({ theme, dice }: Settings): DiceSkin =>
  dice === 'theme' ? THEMES[theme].dice : dice;

/** The colours of the theme for the style sheets. */
export function coloursOf({ theme }: Settings): Record<string, string> {
  const { floor, shadow, mark, paper, ink, softInk, line, worth, onWorth } = THEMES[
    theme
  ] as StudioTheme;
  return {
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
  };
}
