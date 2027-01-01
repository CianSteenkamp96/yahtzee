import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { APP_NAME } from '../src/ui/app-name.ts';
import { ICONS, iconOf } from './icon.ts';

const read = (path: string) => readFileSync(`public/${path}`);
/** Width and height stand at a fixed place in every PNG. */
const sizeOf = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];
const page = readFileSync('index.html', 'utf8');
const manifest = JSON.parse(read('manifest.webmanifest').toString());

test('every icon is there in its size', () => {
  for (const { file, size } of ICONS)
    expect([file, sizeOf(read(file))]).toEqual([file, [size, size]]);
});

test('the icon is the drawing that the script makes now', () => {
  expect(read('icon.svg').toString()).toBe(iconOf('round'));
});

test('the manifest and the page name only icons that are there, with their size', () => {
  const named = manifest.icons.map(({ src, sizes }: { src: string; sizes: string }) => {
    const icon = ICONS.find(({ file }) => `/${file}` === src);
    return sizes === `${icon?.size}x${icon?.size}`;
  });
  expect(named).toEqual([true, true, true]);
  const links = [...page.matchAll(/<link [^>]*href="\/((?!src)[^"]+)"/g)].map(
    ([, path]) => path ?? '',
  );
  expect(links).toHaveLength(3);
  for (const path of links) expect([path, existsSync(`public/${path}`)]).toEqual([path, true]);
});

test('the name is the same everywhere, and nothing else depends on it', () => {
  expect([manifest.name, manifest.short_name]).toEqual([APP_NAME, APP_NAME]);
  expect(page).toContain(`<title>${APP_NAME}</title>`);
  const { name: _, short_name: __, ...others } = manifest;
  expect(JSON.stringify(others)).not.toMatch(new RegExp(APP_NAME, 'i'));
  expect(manifest).toMatchObject({ id: '/', start_url: '/', scope: '/', display: 'standalone' });
});
