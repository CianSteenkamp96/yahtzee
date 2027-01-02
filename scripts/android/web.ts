/**
 * Makes the page of the Android app from the built web app. The app and its updates get the same files.
 *   node scripts/android/web.ts dist android/build/web
 */
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

/** What only a server or a browser uses, and the page to get this app. */
const WEB_ONLY =
  /^(_headers|sw\.js|manifest\.webmanifest|icon-.*\.png|get\.html|get-.*\.(js|css))$/;

/** The page has no server that sends its rules, so it says them itself. `frame-ancestors` works only in a header. */
export function pageOf(html: string, headers: string): string {
  const policy = headers.match(/Content-Security-Policy: (.*); frame-ancestors 'none'/)?.[1];
  if (!policy || !html.includes('<html ') || !html.includes('<head>')) {
    throw new Error('The page or its headers look different now');
  }
  return html
    .replace('<html ', '<html class="android" ')
    .replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${policy}" />`);
}

export function makeWeb(from: string, to: string): void {
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true, filter: (path) => !WEB_ONLY.test(basename(path)) });
  const page = join(to, 'index.html');
  const headers = readFileSync(join(from, '_headers'), 'utf8');
  writeFileSync(page, pageOf(readFileSync(page, 'utf8'), headers));
}

if (import.meta.main) makeWeb(process.argv[2] ?? '', process.argv[3] ?? '');
