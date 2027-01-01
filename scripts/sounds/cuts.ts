/** Where the recordings of dice come from, and which moments of them we use. */
import type { SoundSet } from '../../src/ui/sounds/sets.ts';

type Source = {
  readonly name: string;
  readonly author: string;
  /** The page that gives the licence. */
  readonly page: string;
  /** Freesound gives its originals only to members, so these are the same recordings as MP3. */
  readonly file: string;
  readonly sha256: string;
  readonly licence: 'CC0-1.0';
  /** When we read that licence on that page. */
  readonly checked: string;
};

const freesound = (author: string, id: number, name: string, file: string, sha256: string) =>
  ({
    name,
    author,
    page: `https://freesound.org/people/${author}/sounds/${id}/`,
    file: `https://cdn.freesound.org/previews/${Math.floor(id / 1000)}/${file}-hq.mp3`,
    sha256,
    licence: 'CC0-1.0',
    checked: '2027-01-01',
  }) satisfies Source;
/** "License CC0 (public domain)". Its page https://bigsoundbank.com/licenses.html names CC0 1.0. */
const bigSoundBank = (page: string, id: string, name: string, sha256: string) =>
  ({
    name,
    author: 'Joseph Sardin',
    page: `https://bigsoundbank.com/${page}-s${id}.html`,
    file: `https://bigsoundbank.com/UPLOAD/bwf-en/${id}.wav`,
    sha256,
    licence: 'CC0-1.0',
    checked: '2027-01-01',
  }) satisfies Source;

export const SOURCES = {
  two: bigSoundBank(
    'two-dice-on-wooden-table',
    '0581',
    'Two dice on wooden table',
    '1d4a867a45c07ff951688196c9b1d7ccd4934bd146d370baf1ebb0c5c52a0ea2',
  ),
  four: bigSoundBank(
    'four-dice-on-wooden-table',
    '0582',
    'Four dice on wooden table',
    'c952dfda43a7d1b6a083d233f25d1e11759f8e8ea70c6d9c1a79748b9619c299',
  ),
  slam1: freesound(
    '2BACH',
    185967,
    'Dice (1) slam on felt',
    '185967_878622',
    'a09cb22759e8224fbf60f7162d8b53d8d9d1bd34367afe29fee5b841afe432bf',
  ),
  slam3: freesound(
    '2BACH',
    185977,
    'Dice (3) slam on felt',
    '185977_878622',
    '397526230990aa2c3b0e88a4d5aa5d5ed3a99d412ec5e88920df243f3c92de62',
  ),
  pour3: freesound(
    '2BACH',
    185970,
    'Dice (3) pour on felt',
    '185970_878622',
    '7247b6d584d62f042bce5596651cd19a71704aad44db1dc788a77e70c3046262',
  ),
  pour6: freesound(
    '2BACH',
    185982,
    'Dice (6) pour on felt',
    '185982_878622',
    'e6316f268a44a1f52c277a83370a8dad0ecff9f37130df92d7c5a075bc85227e',
  ),
  cup: freesound(
    'Frankail',
    151165,
    'Cachos y dados',
    '151165_2732374',
    '8d0313a3a4bc5a13c85df987b7d895c73b56657cb2d8928df91f5492aded2e2d',
  ),
  jar: freesound(
    'Oldome',
    853759,
    'Games, misc, dice, plastic_dice, glass, container, shake, rattle',
    '853759_12380230',
    '5a60d7fec2e9a83c8468c5bf070f4f180bd0be22205136f955cb72ee84a3dd51',
  ),
  bowl: freesound(
    'digital.arts.MA',
    626203,
    'dice in a glass bowl',
    '626203_13854561',
    '8bdccd04945103e047bfab772d7e421df00e6c50b71ea1127f77f1b09685b69f',
  ),
} as const;

/** Starts at one knock and ends before the next. A knock that stands alone for 90 ms is rare. */
export type Cut = readonly [source: keyof typeof SOURCES, atSeconds: number, ms: number];

export const CUTS: Readonly<Record<Exclude<SoundSet, 'arcade'>, readonly Cut[]>> = {
  wood: [
    ['two', 4.105, 78],
    ['two', 12.831, 58],
    ['two', 19.469, 48],
    ['two', 21.575, 66],
    ['two', 24.195, 64],
    ['two', 26.505, 60],
    ['four', 4.933, 44],
    ['four', 8.007, 52],
    ['four', 18.127, 76],
    ['four', 21.201, 36],
  ],
  felt: [
    ['slam1', 0.145, 88],
    ['slam1', 2.699, 88],
    ['slam1', 6.791, 88],
    ['slam3', 0.229, 88],
    ['slam3', 2.961, 88],
    ['pour3', 0.251, 60],
    ['pour3', 1.899, 88],
    ['pour3', 8.105, 88],
    ['pour3', 10.263, 86],
    ['pour6', 3.991, 56],
  ],
  leather: [
    ['cup', 2.327, 56],
    ['cup', 2.663, 40],
    ['cup', 3.039, 44],
    ['cup', 3.177, 80],
    ['cup', 3.469, 54],
    ['cup', 3.651, 82],
    ['cup', 4.737, 80],
    ['cup', 4.883, 74],
    ['cup', 6.875, 88],
    ['cup', 7.449, 88],
  ],
  glass: [
    ['jar', 3.611, 46],
    ['jar', 18.274, 36],
    ['jar', 25.359, 38],
    ['jar', 28.019, 36],
    ['bowl', 3.145, 38],
    ['bowl', 7.359, 56],
    ['bowl', 7.467, 56],
    ['bowl', 13.627, 88],
    ['bowl', 14.321, 88],
    ['bowl', 19.727, 48],
  ],
};
