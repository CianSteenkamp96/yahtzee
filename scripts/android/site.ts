/** The site with the Android app: what is on it, what Cloudflare has to know, and if it is right online. */
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { waitFor } from '../online.ts';
import { hashOf, type List } from './latest.ts';
import { NEWEST_APK } from './values.ts';

/** What the site gives for a name. `null`: it says that there is nothing. Everything else fails. */
export type Found = { readonly bytes: Buffer; readonly headers?: Headers } | null;
export type Place = {
  look(name: string): Promise<Found>;
  /** Puts a folder that `makeSite` made in the place of the whole site. */
  put(site: string): Promise<void>;
};

export function online(address: string): Omit<Place, 'put'> {
  return {
    async look(name) {
      const answer = await fetch(new URL(name, address), {
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(60_000),
      });
      if (answer.status === 404) return null;
      if (answer.status !== 200) throw new Error(`${name} gives ${answer.status}`);
      return { bytes: Buffer.from(await answer.arrayBuffer()), headers: answer.headers };
    },
  };
}

/** These keep their name and change with each version. Nobody may keep an old one. */
const CHANGING = ['latest', NEWEST_APK];
/** Installed apps ask for the files, and never for a page. */
export const HEADERS = `/*
  Strict-Transport-Security: max-age=63072000
  X-Content-Type-Options: nosniff
  X-Robots-Tag: noindex
/*.apk
  Content-Type: application/vnd.android.package-archive
${CHANGING.map((name) => `/${name}\n  Cache-Control: no-store\n`).join('')}`;

/** What `wrangler` needs. The name comes from the address, so they cannot differ. */
export function settingsFor(updateAddress: string, page: string) {
  const [name, , ...rest] = new URL(updateAddress).hostname.split('.');
  if (rest.join('.') !== 'workers.dev')
    throw new Error(`Not a place at Cloudflare: ${updateAddress}`);
  if (new URL(page).hostname.split('.')[0] === name) {
    throw new Error('That is the place of the web app, and this would take it away');
  }
  return {
    name,
    compatibility_date: '2026-12-17',
    workers_dev: true,
    preview_urls: false,
    send_metrics: false,
    assets: { directory: './files' },
  };
}

/** A whole site in `folder`, from files with their names. */
export function makeSite(
  folder: string,
  files: Readonly<Record<string, string>>,
  settings: object,
) {
  mkdirSync(join(folder, 'files'), { recursive: true });
  for (const [name, from] of Object.entries(files)) copyFileSync(from, join(folder, 'files', name));
  writeFileSync(join(folder, 'files/_headers'), HEADERS);
  writeFileSync(join(folder, 'wrangler.json'), JSON.stringify(settings));
}

/** What each file of a site has to be. Ask this before anything else gets the folder. */
export const hashesOf = (site: string): Map<string, string> =>
  new Map(
    readdirSync(join(site, 'files'))
      .filter((name) => name !== '_headers')
      .map((name) => [name, hashOf(readFileSync(join(site, 'files', name)))]),
  );

/** Fails if the place does not have exactly these files, after some minutes at most. */
export async function expectOnline(
  place: Omit<Place, 'put'>,
  hashes: ReadonlyMap<string, string>,
  wait = waitFor,
): Promise<void> {
  const problems = await wait(async () => {
    const found = [...hashes].map(async ([name, hash]) => {
      const file = await place.look(name).catch(() => null);
      if (!file || hashOf(file.bytes) !== hash) return [`${name} is missing or another file`];
      const isKept = CHANGING.includes(name) && file.headers?.get('cache-control') !== 'no-store';
      return file.headers && isKept ? [`${name} can be an old one`] : [];
    });
    return (await Promise.all(found)).flat();
  });
  if (problems.length > 0)
    throw new Error(`Online is not what it should be:\n${problems.join('\n')}`);
}

/** The files of a version, each as its list says. */
export async function filesOf(place: Omit<Place, 'put'>, list: List, folder: string) {
  const files: Record<string, string> = {};
  for (const { name, size, hash } of [list.web, list.apk]) {
    const file = await place.look(name);
    if (!file || file.bytes.length !== size || hashOf(file.bytes) !== hash) {
      throw new Error(`${name} is online, but it is not what its list says`);
    }
    files[name] = join(folder, name);
    writeFileSync(files[name], file.bytes);
  }
  return files;
}
