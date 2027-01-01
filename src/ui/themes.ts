import type { DiceSkin } from './dice/index.ts';

/** All colours of a theme. Adding one needs nothing else. See decision 0004. */
export type Theme = {
  readonly look: 'studio' | 'lounge';
  /** The lightest and the darkest colour of what the dice lie on: the floor or the tray. */
  readonly floor: readonly [string, string];
  /** The shadow of a die: red, green and blue. */
  readonly shadow: string;
  /** The bar under a held die, and the line around the one with the keyboard focus. */
  readonly mark: string;
  /** The dice of this theme, unless someone chooses others. */
  readonly dice: DiceSkin;
};

/** What Studio needs besides that. */
export type StudioTheme = Theme & {
  readonly look: 'studio';
  /** What the scorecard is written on. */
  readonly paper: string;
  readonly ink: string;
  /** For what matters less. */
  readonly softInk: string;
  /** Between two rows. Only decoration. */
  readonly line: string;
  /** Behind points that a row is worth now. */
  readonly worth: string;
  readonly onWorth: string;
};

/** Saved games and settings use these names, so they never change. */
export const THEMES = {
  ember: {
    look: 'studio',
    floor: ['#ff5a33', '#f43f18'],
    shadow: '110 20 0',
    mark: '#141414',
    dice: { colour: 'white', material: 'matte' },
    paper: '#ffffff',
    ink: '#141414',
    softInk: '#5c5c5c',
    line: '#e4e4e4',
    worth: '#ff4b24',
    onWorth: '#141414',
  },
  cobalt: {
    look: 'studio',
    floor: ['#416bf6', '#2c56ef'],
    shadow: '8 20 90',
    mark: '#ffffff',
    dice: { colour: 'white', material: 'matte' },
    paper: '#ffffff',
    ink: '#101522',
    softInk: '#566074',
    line: '#e1e5ee',
    worth: '#9db8ff',
    onWorth: '#141414',
  },
  citrus: {
    look: 'studio',
    floor: ['#ffd94a', '#f9c31f'],
    shadow: '90 60 0',
    mark: '#17140a',
    dice: { colour: 'black', material: 'matte' },
    paper: '#ffffff',
    ink: '#17140a',
    softInk: '#625d4c',
    line: '#e8e5da',
    worth: '#ffd02b',
    onWorth: '#141414',
  },
  blush: {
    look: 'studio',
    floor: ['#ffb3c9', '#fb94b3'],
    shadow: '130 20 60',
    mark: '#2a1220',
    dice: { colour: 'pink', material: 'matte' },
    paper: '#ffffff',
    ink: '#2a1220',
    softInk: '#6f5664',
    line: '#f0e2e8',
    worth: '#ffa9c2',
    onWorth: '#141414',
  },
  night: {
    look: 'studio',
    floor: ['#30373a', '#22282a'],
    shadow: '0 0 0',
    mark: '#f3f5f5',
    dice: { colour: 'green', material: 'matte' },
    paper: '#131517',
    ink: '#f3f5f5',
    softInk: '#a0a8ab',
    line: '#2b3033',
    worth: '#7fe3c4',
    onWorth: '#141414',
  },
  wine: {
    look: 'lounge',
    floor: ['#6d1a30', '#43101f'],
    shadow: '20 0 6',
    mark: '#ffeae2',
    dice: { colour: 'ivory', material: 'shiny' },
  },
  felt: {
    look: 'lounge',
    floor: ['#185d40', '#0b3826'],
    shadow: '2 20 10',
    mark: '#f3f6ea',
    dice: { colour: 'red', material: 'shiny' },
  },
  ocean: {
    look: 'lounge',
    floor: ['#1b557b', '#0c2f4a'],
    shadow: '2 14 26',
    mark: '#eaf6fc',
    dice: { colour: 'white', material: 'shiny' },
  },
  smoke: {
    look: 'lounge',
    floor: ['#413d3b', '#242120'],
    shadow: '0 0 0',
    mark: '#f5f1ee',
    dice: { colour: 'orange', material: 'shiny' },
  },
} satisfies Record<string, Theme | StudioTheme>;

export type ThemeId = keyof typeof THEMES;

export const LOOK_NAMES = { studio: 'Studio', lounge: 'Lounge' } as const;

/** The themes of the looks that this version of the app has. */
export const THEME_IDS = (Object.keys(THEMES) as ThemeId[]).filter((id) => 'paper' in THEMES[id]);
