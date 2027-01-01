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
function picture(content: string, variant: number): string {
  const [x, y] = [variant & 1 ? -1 : 1, variant & 2 ? -1 : 1];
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

type Vein = readonly (readonly [x: number, y: number, width: number])[];

/** A shape along points, that gets wider and thinner. */
function taper(points: Vein): string {
  const side = (sign: number) =>
    points.map(([x, y, width], index) => {
      const [fromX, fromY] = points[index - 1] ?? [x, y];
      const [toX, toY] = points[index + 1] ?? [x, y];
      const length = Math.hypot(toX - fromX, toY - fromY) || 1;
      const away = (sign * width) / 2 / length;
      return [x - (toY - fromY) * away, y + (toX - fromX) * away] as const;
    });
  const around = [...side(1), ...side(-1).reverse()];
  const at = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const curves = around.map(([x, y], index) => {
    const [nextX, nextY] = around[(index + 1) % around.length] ?? [x, y];
    return `Q${at(x, y)} ${at((x + nextX) / 2, (y + nextY) / 2)}`;
  });
  const [firstX, firstY] = around[0] ?? [0, 0];
  const [lastX, lastY] = around.at(-1) ?? [0, 0];
  return `M${at((firstX + lastX) / 2, (firstY + lastY) / 2)}${curves.join('')}Z`;
}

/** Darker bands through the whole stone. They run below the pips too, so they stay soft. */
const BANDS =
  'M-12 34C14 8 34 44 58 24S92 14 112 -8M-12 92C18 58 42 90 66 60S96 52 112 30M30 112C52 92 78 96 112 74';

/**
 * Three blocks of marble. Each has one broad vein, which runs where no pip ever is and gets thin
 * between two pips, and fine ones that flow along with it.
 */
const MARBLE: readonly { broad: readonly Vein[]; fine: string }[] = [
  {
    broad: [
      [
        [70, -5, 1],
        [61, 6, 2.4],
        [56, 11, 4.4],
        [52, 20, 2.2],
        [45, 27, 4],
        [41, 35, 2.4],
        [33, 38, 0.8],
        [18, 37, 0.8],
        [-5, 45, 2],
      ],
    ],
    fine: 'M52 20C47 14 46 6 47 -3M41 35C36 46 40 54 37 63S22 76 8 103M103 61C84 63 72 60 62 64S50 84 41 88 26 96 20 103M62 64C70 74 88 78 103 88',
  },
  {
    broad: [
      [
        [28, 105, 1.4],
        [38, 95, 2.6],
        [44, 86, 4.8],
        [49, 81, 2],
        [55, 71, 3.4],
        [61, 65, 1],
        [76, 62.5, 0.7],
        [105, 47, 2],
      ],
      [
        [49, 81, 1.2],
        [55, 90, 2.4],
        [56, 105, 1],
      ],
    ],
    fine: 'M-3 30C12 34 26 40 38 37S44 20 54 14 66 4 70 -3M38 37C37 48 34 56 38 64L44 86M88 -3C84 14 90 30 82 38S64 42 62 52 64 60 61 65',
  },
  {
    broad: [
      [
        [41, -5, 1.2],
        [45, 8, 2.4],
        [52, 15, 1.2],
        [51, 24, 2.8],
        [56, 32, 1.2],
        [64, 37.5, 0.6],
        [84, 38, 0.8],
        [105, 30, 2],
      ],
      [
        [60, 105, 1.6],
        [52, 92, 2.8],
        [55, 82, 1.2],
        [49, 73, 2.4],
        [41, 65, 1],
        [30, 62.5, 0.6],
        [12, 63, 0.8],
        [-5, 72, 2],
      ],
    ],
    fine: 'M52 15C64 10 84 12 103 2M56 32C62 42 60 54 64 62S84 84 88 103M52 92C38 90 22 88 -3 98M51 24C42 34 38 44 37.5 62M-3 14C10 10 14 4 15 -3',
  },
];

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

  wooden: (shades: Shades, variant: number): Face => {
    const { light, base, dark } = shades;
    const [ink, weak] = isDeep(shades) ? ['#000', 0.42] : ['#4a2600', 0.25];
    const lines = (every: number, rest: number) =>
      GRAIN.filter((_, index) => index % every === rest).join('');
    const knot = `<g fill="none" stroke="${ink}" stroke-opacity="${weak + 0.15}" stroke-width="1">${KNOT}</g>`;
    const grain =
      line(GRAIN.join(''), ink, 0.7, weak) + line(lines(4, 1), ink, 1.9, weak * 0.8) + knot;
    return {
      background: `${picture(grain, variant)}, linear-gradient(100deg, ${mix(light, '#c9975f', 30)}, ${mix(base, '#b98a50', 30)} 55%, ${mix(light, '#c9975f', 36)})`,
      boxShadow: `inset 0 -.03em .04em ${clear(dark, 90)}, inset 0 .015em .02em ${clear(WHITE, 35)}`,
      borderRadius: '.13em',
    };
  },

  marble: (shades: Shades, variant: number): Face => {
    const { light, base, dark } = shades;
    const ink = isDeep(shades) ? WHITE : '#3b3440';
    const { broad, fine } = MARBLE[Math.floor(variant / 4)] ?? { broad: [], fine: '' };
    const shape = broad.map(taper).join('');
    // Beside the middle there are pips, so there a vein fades.
    const fade = [0.35, 0.08, 0.08, 1, 1, 0.08, 0.08, 0.35]
      .map((seen, index) => {
        const x = [0, 14, 38, 43, 57, 62, 86, 100][index];
        return `<stop offset="${x}%" stop-color="${ink}" stop-opacity="${seen}"/>`;
      })
      .join('');
    const veins =
      `<defs><linearGradient id="a" gradientUnits="userSpaceOnUse" x2="100">${fade}</linearGradient></defs>` +
      [15, 9, 4].map((width) => line(BANDS, dark, width, 0.17)).join('') +
      line(shape, 'url(#a)', 18, 0.09) +
      line(shape, 'url(#a)', 10, 0.1) +
      line(shape, 'url(#a)', 4, 0.14) +
      line(fine, ink, 4, 0.05) +
      line(fine, ink, 0.6, isDeep(shades) ? 0.24 : 0.32) +
      `<path d="${shape}" fill="url(#a)" fill-opacity="${isDeep(shades) ? 0.55 : 0.42}"/>`;
    const [cloudX, cloudY] = variant & 1 ? [18, 72] : [82, 68];
    return {
      background: [
        `radial-gradient(.34em .05em at 50% 5%, rgb(255 255 255 / .75) 20%, transparent)`,
        picture(veins, variant),
        `radial-gradient(.5em .35em at ${cloudX}% ${cloudY}%, ${clear(dark, 40)}, transparent)`,
        `radial-gradient(.5em .25em at ${100 - cloudX}% 42%, ${clear(dark, 30)}, transparent)`,
        `linear-gradient(150deg, ${mix(light, base, isDeep(shades) ? 65 : 35)}, ${base})`,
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
      boxShadow: `inset 0 0 0 .02em rgb(255 255 255 / .85), inset 0 0 0 .085em rgb(255 255 255 / .2), inset 0 0 .02em .09em ${clear(dark, isDeep(shades) ? 40 : 75)}, 0 0 0 .012em ${clear(dark, 55)}, inset -.03em -.05em .16em ${clear(dark, 70)}`,
      borderRadius: '.22em',
    };
  },
};

export const DICE_COLOURS = Object.keys(SHADES) as readonly DiceColour[];
export const DICE_MATERIALS = Object.keys(DRAW) as readonly DiceMaterial[];

const drawn = new Map<string, Face>();
/**
 * Draws one face without its pips. `variant`, from 0 to 11, changes the pattern of wood and marble.
 * It is kept, because a throw needs 30 faces at once.
 */
export function drawFace({ colour, material }: DiceSkin, variant: number): Face {
  const key = `${colour} ${material} ${variant}`;
  const face = drawn.get(key) ?? DRAW[material](SHADES[colour], variant);
  drawn.set(key, face);
  return face;
}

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
