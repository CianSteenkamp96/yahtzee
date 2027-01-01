/** What a throw can sound like. Saved with the settings, so a name never changes its meaning. */
export const SOUNDS = ['wood', 'felt', 'leather', 'glass', 'arcade', 'none'] as const;
export type Sound = (typeof SOUNDS)[number];
export type SoundSet = Exclude<Sound, 'none'>;

export const SOUND_NAMES: Readonly<Record<Sound, string>> = {
  wood: 'Wooden table',
  felt: 'Felt',
  leather: 'Leather cup',
  glass: 'Glass',
  arcade: 'Arcade',
  none: 'None',
};

/** A set is this many knocks of one die, one after the other, each in an equal part of this length. */
export const KNOCKS = 10;
export const KNOCK_MS = 90;
/** Samples in a second. Dice have little above 12 kHz, so more only makes the files bigger. */
export const RATE = 24_000;

/** How loud each set plays, so that a throw is as loud in every set. See decision 0011. */
export const LOUDNESS: Readonly<Record<SoundSet, number>> = {
  wood: 0.327,
  felt: 0.332,
  leather: 0.204,
  glass: 0.18,
  arcade: 0.09,
};
