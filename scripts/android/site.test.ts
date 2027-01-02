import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { itemOf } from './latest.ts';
import { expectOnline, type Found, filesOf, hashesOf, makeSite, settingsFor } from './site.ts';
import { valuesIn } from './values.ts';

const folder = mkdtempSync(join(tmpdir(), 'android-site-'));
afterAll(() => rmSync(folder, { recursive: true }));
const site = join(folder, 'site');
beforeAll(() => {
  for (const name of ['list', 'app']) writeFileSync(join(folder, name), name);
  makeSite(
    site,
    { latest: join(folder, 'list'), 'app.apk': join(folder, 'app') },
    settingsFor('https://dice.someone.workers.dev/', 'https://play.someone.workers.dev'),
  );
});

test('the settings name the place of the address, and only its files', () => {
  expect(JSON.parse(readFileSync(join(site, 'wrangler.json'), 'utf8'))).toMatchObject({
    name: 'dice',
    assets: { directory: './files' },
    preview_urls: false,
    send_metrics: false,
  });
  expect(readdirSync(join(site, 'files')).sort()).toEqual(['_headers', 'app.apk', 'latest']);
});

test('the place of the web app is refused, and so is one somewhere else', () => {
  const { page } = valuesIn('.');
  expect(() => settingsFor(`${page}/`, page)).toThrow('the place of the web app');
  expect(() => settingsFor('https://dice.example.com/', page)).toThrow('Not a place at Cloudflare');
});

const place = (files: Record<string, Found | Error>) => ({
  async look(name: string) {
    const found = files[name] ?? null;
    if (found instanceof Error) throw found;
    return found;
  },
});
const file = (text: string, cache = 'no-store') => ({
  bytes: Buffer.from(text),
  headers: new Headers({ 'cache-control': cache }),
});
const once = (look: () => Promise<string[]>) => look();

test('everything online is compared with what was there before the upload', async () => {
  const hashes = hashesOf(site);
  const compare = (files: Record<string, Found | Error>) =>
    expectOnline(place(files), hashes, once);
  await compare({ latest: file('list'), 'app.apk': file('app') });
  await expect(compare({ latest: file('other'), 'app.apk': file('app') })).rejects.toThrow(
    'latest is',
  );
  await expect(compare({ latest: file('list') })).rejects.toThrow('app.apk is missing');
  const down = { latest: file('list'), 'app.apk': new Error('no answer') };
  await expect(compare(down)).rejects.toThrow('app.apk is missing');
  // Or someone could get an old version for days.
  const kept = { latest: file('list', 'max-age=60'), 'app.apk': file('app') };
  await expect(compare(kept)).rejects.toThrow('latest can be an old one');
});

test('the files of the version before go online again only when its list names exactly them', async () => {
  const [web, apk] = [Buffer.from('web'), Buffer.from('apk')];
  const list = {
    ...{ version: '2.0.0', side: 1, android: 27, before: null },
    web: itemOf('2.0.0.zip', web),
    apk: itemOf('2.0.0.apk', apk),
  };
  const good = { '2.0.0.zip': { bytes: web }, '2.0.0.apk': { bytes: apk } };
  const files = await filesOf(place(good), list, folder);
  expect(Object.keys(files)).toEqual(['2.0.0.zip', '2.0.0.apk']);
  for (const bad of [{ bytes: Buffer.from('wep') }, null]) {
    await expect(filesOf(place({ ...good, '2.0.0.zip': bad }), list, folder)).rejects.toThrow(
      '2.0.0.zip',
    );
  }
});
