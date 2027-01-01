/**
 * Makes the icon of the app: node scripts/icon.ts
 *
 * A die of Studio on the floor of Ember, from our own colours. `icon.svg` is the drawing, and the rest are
 * pictures of it for what cannot show a drawing.
 */
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { THEMES } from '../src/ui/themes.ts';

/**
 * `round` has corners of its own. `full` fills the square, and the device cuts it into a shape. `die` has nothing
 * behind it: Android moves it over the floor.
 */
type Shape = 'round' | 'full' | 'die';
export const ICONS: readonly { file: string; size: number; shape: Shape }[] = [
  { file: 'icon-192.png', size: 192, shape: 'round' },
  { file: 'icon-512.png', size: 512, shape: 'round' },
  { file: 'icon-full-512.png', size: 512, shape: 'full' },
  { file: 'icon-full-180.png', size: 180, shape: 'full' },
];

/** Android shows only the middle two thirds. The floor is in `drawable/icon_floor.xml`. */
export const ANDROID_DIE = {
  path: 'android/app/src/main/res/drawable-nodpi/icon_die.png',
  size: 432,
};
const SIDES = { round: 300, full: 264, die: 176 };

const { floor, shadow, mark } = THEMES.ember;
const PIPS = [
  [-1, -1],
  [1, -1],
  [0, 0],
  [-1, 1],
  [1, 1],
] as const;

/** A square of 512. A device can cut off all but the middle 80%, so there the die is smaller. */
export function iconOf(shape: Shape): string {
  const side = SIDES[shape];
  const [drop, soft] = shape === 'die' ? [14, 9] : [22, 14];
  const die = `x="${-side / 2}" width="${side}" height="${side}" rx="${side * 0.22}"`;
  const pips = PIPS.map(
    ([x, y]) => `<circle cx="${(x * side) / 4}" cy="${(y * side) / 4}" r="${side * 0.095}"/>`,
  );
  const ground =
    shape === 'die'
      ? ''
      : `<rect width="512" height="512" rx="${shape === 'round' ? 112 : 0}" fill="url(#floor)"/>\n`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="A die">
<defs>
<linearGradient id="floor" x2="0" y2="1"><stop stop-color="${floor[0]}"/><stop offset="1" stop-color="${floor[1]}"/></linearGradient>
<linearGradient id="die" x2="0" y2="1"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#eceae7"/></linearGradient>
<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${soft}"/></filter>
</defs>
${ground}<g transform="translate(256 256) rotate(-8)">
<rect ${die} y="${-side / 2 + drop}" fill="rgb(${shadow})" opacity="0.38" filter="url(#soft)"/>
<rect ${die} y="${-side / 2}" fill="url(#die)"/>
<g fill="${mark}">${pips.join('')}</g>
</g>
</svg>
`;
}

if (import.meta.main) {
  const browser = await chromium.launch();
  const all = [
    ...ICONS.map(({ file, size, shape }) => ({ path: `public/${file}`, size, shape })),
    { ...ANDROID_DIE, shape: 'die' as const },
  ];
  for (const { path, size, shape } of all) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(
      `<style>body { margin: 0 } svg { display: block }</style>${iconOf(shape)}`,
    );
    await page.screenshot({ path, omitBackground: true });
  }
  await browser.close();
  writeFileSync('public/icon.svg', iconOf('round'));
}
