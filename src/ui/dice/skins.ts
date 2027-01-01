export type DiceColour = keyof typeof SHADES;
export type DiceMaterial = keyof typeof DRAW;
/** What dice look like. Settings keep these words, so they never change. */
export type DiceSkin = { readonly colour: DiceColour; readonly material: DiceMaterial };

type Shades = {
  readonly light: string;
  readonly base: string;
  readonly dark: string;
  readonly pips: string;
};
/** How one face is drawn, as CSS. Lengths are in `em`: a die is 1em wide. */
type Face = {
  readonly background: string;
  readonly boxShadow: string;
  readonly borderRadius: string;
};
type Pip = { readonly background: string; readonly boxShadow: string };

const WHITE = '#ffffff';
const SHADES = {
  ivory: { light: '#fffaf5', base: '#f6dccd', dark: '#cfa48f', pips: '#6d1029' },
  white: { light: '#ffffff', base: '#f1eeec', dark: '#c3bcb9', pips: '#141414' },
  black: { light: '#3b372f', base: '#1b1813', dark: '#050403', pips: WHITE },
  red: { light: '#ec4a56', base: '#c81f30', dark: '#8f0f20', pips: WHITE },
  orange: { light: '#ffa265', base: '#ec7630', dark: '#b04f14', pips: '#2b1a0e' },
  yellow: { light: '#ffe06a', base: '#f7bf1e', dark: '#bd8a00', pips: '#2b2100' },
  green: { light: '#93efd3', base: '#63d3b1', dark: '#3c9f84', pips: '#0c2b23' },
  blue: { light: '#3f78ea', base: '#1f52c8', dark: '#12338a', pips: WHITE },
  purple: { light: '#8b5be0', base: '#6434b8', dark: '#411d80', pips: WHITE },
  pink: { light: '#e63d80', base: '#cc2464', dark: '#8c103f', pips: WHITE },
} satisfies Record<string, Shades>;

const mix = (colour: string, other: string, percent: number) =>
  `color-mix(in srgb, ${colour}, ${other} ${percent}%)`;
const clear = (colour: string, percent: number) =>
  `color-mix(in srgb, ${colour} ${percent}%, transparent)`;
const isDeep = ({ pips }: Shades) => pips === WHITE;

/** A drawing of 100 by 100 as a background. Flipped in four ways, so that faces differ. */
function picture(content: string, flip: number): string {
  const [x, y] = [flip & 1 ? -1 : 1, flip & 2 ? -1 : 1];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="translate(50 50) scale(${x} ${y}) translate(-50 -50)">${content}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 0 0 / 100% 100%`;
}
const line = (d: string, colour: string, width: number, opacity = 1) =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-opacity="${opacity}" stroke-linecap="round"/>`;

/** Lines along the wood, which bend around a knot where no pip ever is. */
const GRAIN = Array.from({ length: 27 }, (_, index) => {
  const y = index * 4 - 2;
  const away = y - 24;
  const points = Array.from({ length: 11 }, (_, step) => {
    const x = step * 10;
    const near = Math.exp(-(((x - 50) / 17) ** 2)) * Math.exp(-Math.abs(away) / 15);
    const wave = 1.3 * Math.sin(x / 19 + index * 0.35);
    return `${x} ${(y + wave + Math.sign(away || 1) * near * 7).toFixed(1)}`;
  });
  return `M${points.join('L')}`;
});
const KNOT = '<ellipse cx="50" cy="24" rx="5.5" ry="2.6"/><ellipse cx="50" cy="24" rx="2" ry="1"/>';

/**
 * The veins of marble, which all flow the same way. The broad ones are shapes that get wider and
 * thinner, and run where no pip ever is. `fine` ones cross them.
 */
const VEINS = {
  broad: [
    'M66 -3C60 6 59 10 53 17S43 28 38 36C31 41 17 37 -3 47C16 41 30 44 39.5 38.5C46 31 50 29 56 19S63 9 70 -3Z',
    'M103 53C88 57 76 62.5 64 61.5C58 66 55 76 49 83S41 94 36 103L40 103C44 95 47 92 52 85S60 69 65 64C76 65 90 60 103 57Z',
  ],
  fine: [
    'M53 17C46 15 41 8 42 -3',
    'M38 37C36 46 40 54 36 63S20 64 -3 74',
    'M36 63C34 74 18 90 12 103',
    'M64 62C60 52 66 44 62 38S82 34 103 24',
    'M62 38C66 28 78 8 92 -3',
    'M49 83C58 90 74 88 84 103',
    'M-3 16C8 13 12 6 14 -3',
  ],
};

/**
 * Carbon: threads that go over two and under two. Drawn five times as wide, in three shapes, which is
 * a lot faster than repeating one small tile while the dice tumble.
 */
function weave(over: string, under: string, shine: string): string {
  const cells = Array.from({ length: 20 }, (_, row) =>
    Array.from({ length: 6 }, (_, tile) => ({ across: (row % 4) + tile * 4 - 4, row })),
  ).flat();
  const threads = cells.map(({ across, row }) => `M${across} ${row}h2v1h-2z`).join('');
  const onThem = cells.map(({ across, row }) => `M${across + 0.35} ${row + 0.15}h1.3v.4h-1.3z`);
  // The same drawing with rows and columns swapped gives the threads that go down.
  const between = cells.map(({ across, row }) => `M${row + 0.15} ${across + 1.35}h.4v1.3h-.4z`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path fill="${under}" d="M0 0h20v20H0z"/><path fill="${over}" d="${threads}"/><path fill="${shine}" opacity=".75" d="${onThem.join('')}"/><path fill="${shine}" opacity=".28" d="${between.join('')}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 0 0 / 100% 100%`;
}

const DRAW = {
  /** Painted wood or plastic without shine: even, with a soft edge at the bottom. */
  matte: ({ light, base, dark }: Shades): Face => ({
    background: `linear-gradient(165deg, ${mix(light, base, 20)}, ${base})`,
    boxShadow: `inset 0 -.075em 0 ${dark}, inset 0 .014em .012em ${mix(light, WHITE, 22)}`,
    borderRadius: '.24em',
  }),

  shiny: (shades: Shades): Face => {
    const { light, base, dark } = shades;
    return {
      background: [
        `radial-gradient(.26em .065em at 50% 8%, rgb(255 255 255 / ${isDeep(shades) ? 0.85 : 1}) 45%, transparent)`,
        `radial-gradient(.32em .11em at 50% 8%, ${clear(dark, isDeep(shades) ? 0 : 32)} 50%, transparent)`,
        `radial-gradient(.04em .09em at 7% 24%, rgb(255 255 255 / .8) 30%, transparent)`,
        `radial-gradient(.5em .1em at 55% 97%, ${clear(mix(light, WHITE, 40), 75)}, transparent)`,
        `linear-gradient(150deg, ${mix(light, base, isDeep(shades) ? 25 : 0)}, ${base})`,
      ].join(','),
      boxShadow: `inset -.04em -.055em .07em ${dark}, inset .02em .02em .02em ${mix(light, WHITE, 60)}`,
      borderRadius: '.22em',
    };
  },

  wooden: (shades: Shades, flip: number): Face => {
    const { light, base, dark } = shades;
    const [ink, weak] = isDeep(shades) ? ['#000', 0.42] : ['#4a2600', 0.2];
    const lines = (every: number, rest: number) =>
      GRAIN.filter((_, index) => index % every === rest).join('');
    const knot = `<g fill="none" stroke="${ink}" stroke-opacity="${weak + 0.15}" stroke-width="1">${KNOT}</g>`;
    const grain =
      line(GRAIN.join(''), ink, 0.7, weak) + line(lines(4, 1), ink, 1.9, weak * 0.8) + knot;
    return {
      background: `${picture(grain, flip)}, linear-gradient(100deg, ${mix(light, '#c9975f', 30)}, ${mix(base, '#b98a50', 30)} 55%, ${mix(light, '#c9975f', 36)})`,
      boxShadow: `inset 0 -.03em .04em ${clear(dark, 90)}, inset 0 .015em .02em ${clear(WHITE, 35)}`,
      borderRadius: '.13em',
    };
  },

  marble: (shades: Shades, flip: number): Face => {
    const { light, base, dark } = shades;
    const ink = isDeep(shades) ? WHITE : '#3b3440';
    const strong = isDeep(shades) ? 0.72 : 0.5;
    const broad = VEINS.broad.join('');
    // Between two pips there is little room, so there a vein fades.
    const stops = [1, 8, 14, 35, 41, 59, 65, 86, 92]
      .map((x, index) => {
        const seen = [0.4, 0.3, 0.1, 0.1, 1, 1, 0.1, 0.1, 0.3][index];
        return `<stop offset="${x}%" stop-color="${ink}" stop-opacity="${seen}"/>`;
      })
      .join('');
    const veins =
      line(broad, 'url(#a)', 11, 0.06) +
      line(broad, 'url(#a)', 5, 0.1) +
      line(VEINS.fine.join(''), ink, 2.6, 0.07) +
      line(VEINS.fine.join(''), ink, 0.6, 0.3) +
      `<defs><linearGradient id="a" gradientUnits="userSpaceOnUse" x2="100">${stops}</linearGradient></defs><path d="${broad}" fill="url(#a)" fill-opacity="${strong}"/>`;
    return {
      background: [
        `radial-gradient(.34em .05em at 50% 5%, rgb(255 255 255 / .75) 20%, transparent)`,
        picture(veins, flip),
        `radial-gradient(.5em .35em at 80% 70%, ${clear(dark, 32)}, transparent)`,
        `radial-gradient(.45em .3em at 12% 48%, ${clear(dark, 24)}, transparent)`,
        `linear-gradient(150deg, ${mix(light, base, 45)}, ${base})`,
      ].join(','),
      boxShadow: `inset -.02em -.03em .05em ${dark}`,
      borderRadius: '.17em',
    };
  },

  carbon: (shades: Shades): Face => {
    const { light, base, dark } = shades;
    return {
      background: `linear-gradient(140deg, rgb(255 255 255 / .2), transparent 42%), ${weave(base, dark, light)}`,
      boxShadow: `inset 0 0 0 .025em ${mix(light, WHITE, 25)}, inset 0 0 .09em .02em ${dark}`,
      borderRadius: '.2em',
    };
  },

  /** You see the floor through it, most of all in the middle. */
  glass: (shades: Shades): Face => {
    const { light, base, dark } = shades;
    // Dark pips need more colour behind them on a dark floor.
    const [middle, around] = isDeep(shades) ? [60, 76] : [68, 84];
    return {
      background: [
        `linear-gradient(135deg, rgb(255 255 255 / .9) 9.5%, transparent 10% 12%, rgb(255 255 255 / .55) 12.5% 14%, transparent 14.5%)`,
        `radial-gradient(.4em .09em at 60% 95%, rgb(255 255 255 / .9), transparent)`,
        `radial-gradient(circle at 50% 46%, ${clear(base, middle)}, ${clear(base, around)} 45%, ${clear(mix(light, WHITE, 15), 88)} 78%)`,
      ].join(','),
      boxShadow: `inset 0 0 0 .02em rgb(255 255 255 / .85), inset 0 0 0 .085em rgb(255 255 255 / .2), inset 0 0 .02em .09em ${clear(dark, 40)}, inset -.03em -.05em .16em ${clear(dark, 70)}`,
      borderRadius: '.22em',
    };
  },
};

export const DICE_COLOURS = Object.keys(SHADES) as readonly DiceColour[];
export const DICE_MATERIALS = Object.keys(DRAW) as readonly DiceMaterial[];

/** Draws one face without its pips. `flip`, from 0 to 3, turns the pattern of wood and marble. */
export const drawFace = ({ colour, material }: DiceSkin, flip: number): Face =>
  DRAW[material](SHADES[colour], flip);

/** Dark pips are drilled, with light on their lower edge. In glass all pips have a shadow below. */
export const drawPip = ({ colour, material }: DiceSkin): Pip => {
  const shades = SHADES[colour];
  const drilled = isDeep(shades) ? 'none' : '0 .012em .008em rgb(255 255 255 / .4)';
  const floating = `.03em .045em .035em ${clear(isDeep(shades) ? '#000' : shades.dark, 24)}`;
  return {
    background: shades.pips,
    boxShadow: material === 'glass' ? floating : drilled,
  };
};

/** What you see between the faces at the rounded corners of a die that tumbles. */
export const drawInside = ({ colour, material }: DiceSkin) => ({
  background: material === 'glass' ? clear(SHADES[colour].base, 40) : SHADES[colour].base,
});
/** Light that falls through glass colours its shadow. */
export const shadowTint = ({ colour, material }: DiceSkin) =>
  material === 'glass' ? clear(mix(SHADES[colour].base, '#000', 30), 62) : undefined;
