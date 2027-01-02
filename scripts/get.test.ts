import { readFileSync } from 'node:fs';
import { encode } from 'uqr';
import { expect, test } from 'vitest';
import { APP_NAME } from '../src/ui/app-name.ts';
import { coloursOf } from '../src/ui/settings.ts';
import { fillGet } from './get.ts';

const html = readFileSync('get.html', 'utf8');
const real = { page: 'https://one.example.com', updateAddress: 'https://two.example.com/' };
const notYet = { ...real, updateAddress: 'https://two.test/' };

test('with a release there is a button to the newest app, and what Android asks', () => {
  const page = fillGet(html, real);
  expect(page).toContain('href="https://two.example.com/app.apk"');
  expect(page).toContain('may not install apps');
  expect(page).not.toContain('is not here yet');
});

test.each(['https://two.test/', 'https://two.example.com', ''])(
  'without a release there is nothing to download, and it says so: "%s"',
  (updateAddress) => {
    const page = fillGet(html, { ...real, updateAddress });
    expect(page).toContain('The Android app is not here yet');
    expect(page).not.toMatch(/app\.apk|may not install apps/);
  },
);

test('on an iPhone the app goes on the home screen, and not this page', () => {
  // From here it would get no icon, and would not work without a connection.
  const steps = html.slice(html.indexOf('data-for="iphone"'), html.indexOf('data-for="laptop"'));
  expect(steps.indexOf('open the game')).toBeGreaterThan(0);
  expect(steps.indexOf('open the game')).toBeLessThan(steps.indexOf('Add to Home Screen'));
  expect(steps.indexOf('Add to Home Screen')).toBeLessThan(steps.indexOf('the new icon'));
  // Friends get the link in a chat, and the browser in there has no home screen.
  expect(steps).toContain('Open this page in Safari first');
});

test('the code leads to this page, with room around it', () => {
  const path = fillGet(html, real).match(/crispEdges" d="([^"]*)"/)?.[1] ?? '';
  const { data, size } = encode('https://one.example.com/get', { ecc: 'M', border: 4 });
  const dark = data.flatMap((row, y) =>
    row.flatMap((isDark, x) => (isDark ? [`M${x} ${y}h1v1h-1z`] : [])),
  );
  expect(path === dark.join('')).toBe(true);
  expect(fillGet(html, real)).toContain(`viewBox="0 0 ${size} ${size}"`);
});

test('nothing stays open in the page, and the name comes from one place', () => {
  expect(html).not.toMatch(new RegExp(`${APP_NAME}(?! is a trademark)`));
  for (const values of [real, notYet]) expect(fillGet(html, values)).not.toMatch(/%\w+%/);
});

test('it says the same about Hasbro as About', () => {
  const words = (text: string) => text.replace(/\s+/g, ' ');
  const line = /Yahtzee is a trademark of Hasbro\.[^<]*/;
  const about = words(readFileSync('src/ui/about.tsx', 'utf8')).match(line)?.[0].trim();
  expect(words(html)).toContain(about);
});

test('it has the colours of the theme that everyone starts with', () => {
  const css = readFileSync('src/ui/get/get.css', 'utf8');
  const all = coloursOf({ theme: 'ember' });
  for (const name of [
    '--floor-top',
    '--floor-end',
    '--die-mark',
    '--paper',
    '--ink',
    '--soft-ink',
    '--line',
  ]) {
    expect(css).toContain(`${name}: ${all[name]};`);
  }
});
