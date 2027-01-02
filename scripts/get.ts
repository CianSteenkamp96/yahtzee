/** Fills `get.html`, the page where people get the Android app. The build does this, see vite.config.ts. */
import { encode } from 'uqr';
import { APP_NAME } from '../src/ui/app-name.ts';
import { isRealAddress, NEWEST_APK, type Values } from './android/values.ts';

/** Only what fits: `release` once the Android app can be online, and `no-release` before. */
const PART = /<!-- (release|no-release) -->([\s\S]*?)<!-- end -->/g;

export function fillGet(html: string, values: Pick<Values, 'page' | 'updateAddress'>): string {
  const { page, updateAddress } = values;
  const app = isRealAddress(updateAddress) ? updateAddress + NEWEST_APK : null;
  const wanted = app ? 'release' : 'no-release';
  return html
    .replace(PART, (_, name, part) => (name === wanted ? part : ''))
    .replaceAll('%NAME%', APP_NAME)
    .replaceAll('%APP%', app ?? '')
    .replace('%CODE%', codeOf(new URL('/get', page).href));
}

/** A QR code as a picture. Without a style in it, because our pages allow none. */
function codeOf(address: string): string {
  // The standard wants four empty squares around it.
  const { data, size } = encode(address, { ecc: 'M', border: 4 });
  const dark = data.flatMap((row, y) =>
    row.flatMap((isDark, x) => (isDark ? [`M${x} ${y}h1v1h-1z`] : [])),
  );
  return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="QR code of this page"><path fill="#fff" d="M0 0h${size}v${size}H0z" /><path shape-rendering="crispEdges" d="${dark.join('')}" /></svg>`;
}
