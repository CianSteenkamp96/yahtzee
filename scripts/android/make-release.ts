/** The steps of a release, see docs/releasing.md. `release.ts` starts them for real, and `practice.ts` with throwaway keys. */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { type Apk, problemsOf, readApk, type Wanted, wantedIn } from './apk.ts';
import { ask, type Images, jobs, makeImages, run } from './containers.ts';
import { codeOf, hashOf, itemOf, type List, linesOf, readList, stepProblem } from './latest.ts';
import { leadTo, openPhone, rehearseFirst, rehearseUpdate } from './rehearse.ts';
import { expectOnline, filesOf, hashesOf, makeSite, type Place, settingsFor } from './site.ts';
import { withTemporary } from './temporary.ts';
import { NEWEST_APK, type Values, valuesIn } from './values.ts';

const ROOT = join(import.meta.dirname, '../..');
const UNSIGNED = 'android/app/build/outputs/apk/release/app-release-unsigned.apk';
const say = (text: string) => console.log(`\n== ${text}`);

/** A copy of a commit, with nothing else of this folder. */
export function exportTo(folder: string, commit: string): string {
  mkdirSync(folder, { recursive: true });
  const words = ['archive', '--format=tar', commit];
  const input = execFileSync('git', words, { cwd: ROOT, maxBuffer: 2 ** 28 });
  execFileSync('tar', ['-x', '-C', folder], { input });
  return folder;
}

/** The only thing that comes out of a build. Other people's code ran there, so it is a file at its own place, and no link to another. */
export function takeBuilt(build: string, to: string): void {
  const path = join(build, UNSIGNED);
  if (!lstatSync(path).isFile() || realpathSync(path) !== join(realpathSync(build), UNSIGNED)) {
    throw new Error('The build gave something else than a file');
  }
  copyFileSync(path, to);
}

/** `wrangler`, from the lock file and installed on its own. What the build had in its hands never gets a key. */
export function toolsIn(temporary: string, images: Images, clean: string): string {
  const tools = join(temporary, 'tools');
  if (existsSync(tools)) return tools;
  mkdirSync(tools);
  for (const name of ['package.json', 'package-lock.json']) {
    copyFileSync(join(clean, name), join(tools, name));
  }
  run(jobs.install(images, tools));
  return tools;
}

export type Order = {
  readonly commit: string;
  /** The folder with the keys. It also keeps every APK that was online, in `released`. */
  readonly keys: string;
  readonly place: (images: Images, temporary: string, clean: string) => Place;
  /** Nothing is online yet. */
  readonly isFirst: boolean;
  /** How many whole games are played in a rehearsal, before the one that stays open. */
  readonly games: number;
  readonly isYes: (version: string, summary: string) => Promise<boolean>;
  /** Only the practice changes a copy of the commit. */
  readonly change?: (copy: string) => void;
  /** Only the practice uses it again. Otherwise it begins empty. */
  readonly store?: string;
};

type Done = { readonly version: string; readonly isOnline: boolean };

/** Gives the version, and if it is online now. */
export const makeRelease = (order: Order): Promise<Done> =>
  withTemporary((temporary) => makeIn(temporary, order));

async function makeIn(temporary: string, order: Order): Promise<Done> {
  const { commit, keys, isFirst, games } = order;
  const at = (...names: string[]) => join(temporary, ...names);
  // The build may change everything in its copy. What signs, checks and uploads comes from the other one.
  const [clean, build] = [exportTo(at('clean'), commit), exportTo(at('build'), commit)];
  for (const copy of [clean, build]) order.change?.(copy);
  const values = valuesIn(clean);
  const wanted = wantedIn(clean);
  const { version } = wanted;
  const settings = settingsFor(values.updateAddress, values.page);

  say('The tools');
  const images = makeImages(clean);
  const place = order.place(images, temporary, clean);

  say('What is online now');
  const released = join(keys, 'released');
  mkdirSync(released, { recursive: true });
  mkdirSync(at('before'));
  const found = await lookBefore({ place, values, wanted, released, isFirst, to: at('before') });
  const { before, kept } = found;
  console.log(before ? `Version ${before.version}` : 'Nothing');

  say(`Build ${version}`);
  run(jobs.install(images, build));
  run(jobs.buildPage(images, build));
  const store = order.store ?? at('store');
  mkdirSync(store, { recursive: true });
  run(jobs.buildApk(images, build, store));

  say('Sign and check the app');
  const work = at('work');
  mkdirSync(work);
  takeBuilt(build, join(work, 'unsigned.apk'));
  const password = join(keys, 'password.txt');
  run(jobs.signApk(images, keys, existsSync(password) ? password : null, work));
  const signed = join(work, 'signed.apk');
  const apk = readApk(signed, images.build);
  mkdirSync(at('web'));
  const size = ask(jobs.takeWeb(images, signed, at('web')));
  const web = at('web/web.zip');
  expectApk(apk, { ...wanted, signer: values.appKey }, size, clean);

  say('Sign the list');
  const list: List = {
    version,
    side: wanted.side,
    android: apk.lowestAndroid,
    before: before?.version ?? null,
    web: itemOf(`${version}.zip`, readFileSync(web)),
    apk: itemOf(`${version}.apk`, readFileSync(signed)),
  };
  mkdirSync(at('list'));
  writeFileSync(at('list/lines'), linesOf(list, values.id, commit));
  run(jobs.signList(images, clean, keys, at('list')));
  const latest = at('list/latest');
  // With the key in the app itself: that one decides on a phone.
  const { version: read } = readList(readFileSync(latest), apk.id, apk.updateKey);
  if (read !== version) throw new Error('The list has another version');

  const files = { ...found.files, [list.web.name]: web, [list.apk.name]: signed };
  // First what is new, next to what is there. A list never names a file that is not online yet.
  makeSite(at('first'), { ...files, ...found.changing }, settings);
  makeSite(at('second'), { ...files, latest, [NEWEST_APK]: signed }, settings);

  say('Rehearse it');
  await openPhone(clean);
  leadTo(at('second/files'), values.updateAddress, clean);
  const olds = new Map<string, string>();
  const oldest = kept.sort((one, other) => codeOf(one) - codeOf(other))[0];
  if (before) olds.set(before.version, found.files[before.apk.name] ?? '');
  // After versions with only web files, most phones still have an older APK.
  if (before && oldest && !olds.has(oldest)) olds.set(oldest, join(released, `${oldest}.apk`));
  for (const [name, old] of olds) {
    console.log(`From ${name}:`);
    const isApk = readApk(old, images.build).side < list.side;
    await rehearseUpdate({ old, apk: signed, version, isApk, games });
  }
  console.log('For someone new:');
  await rehearseFirst(signed, version);

  const kind = before && before.side === list.side ? 'only web files' : 'a new APK';
  const summary = [
    `Version ${version} of ${values.id}, from commit ${commit}`,
    `After ${before?.version ?? 'nothing: this is the first'}. Phones get ${kind}.`,
    `Web files ${kilo(list.web.size)}, APK ${kilo(list.apk.size)}, to ${values.updateAddress}`,
  ].join('\n');
  const isOnline = await putOnline({
    ...{ place, version, signed, released },
    ...{ first: at('first'), second: at('second') },
    isYes: () => order.isYes(version, summary),
  });
  return { version, isOnline };
}

const kilo = (bytes: number) => `${Math.round(bytes / 1000)} kB`;

type Before = {
  /** `null` for the very first version. */
  readonly before: List | null;
  /** The versions in `released`. */
  readonly kept: string[];
  /** The web files and the APK of `before`. */
  readonly files: Readonly<Record<string, string>>;
  /** What keeps its name, as it is online now. */
  readonly changing: Readonly<Record<string, string>>;
};

/** What is online now, in the folder `to`. Fails if `wanted` cannot be the next version. */
export async function lookBefore(now: {
  readonly place: Omit<Place, 'put'>;
  readonly values: Pick<Values, 'id' | 'updateKey'>;
  readonly wanted: Pick<Wanted, 'version' | 'side'>;
  readonly released: string;
  readonly isFirst: boolean;
  readonly to: string;
}): Promise<Before> {
  const { place, values, wanted, released, isFirst, to } = now;
  const kept = readdirSync(released).flatMap((name) => /^([\d.]+)\.apk$/.exec(name)?.[1] ?? []);
  const found = await place.look('latest');
  if (isFirst && found)
    throw new Error('There is a version online already, so this is not the first');
  if (!isFirst && !found)
    throw new Error('Nothing is online. Only for the very first version, add --first');
  const before = found && readList(found.bytes, values.id, values.updateKey);
  const problem = stepProblem(wanted.version, [...kept, ...(before ? [before.version] : [])]);
  if (problem) throw new Error(problem);
  if (!before) return { before, kept, files: {}, changing: {} };
  if (wanted.side < before.side) {
    throw new Error(`The Android side is number ${wanted.side}, and online it is ${before.side}`);
  }
  const files = await filesOf(place, before, to);
  // The same bytes that were verified just now.
  const latest = join(to, 'latest');
  writeFileSync(latest, found.bytes);
  return { before, kept, files, changing: { latest, [NEWEST_APK]: files[before.apk.name] ?? '' } };
}

/** Fails if this APK may not go to a phone. `size` is what `takeWeb` says about its web files. */
export function expectApk(apk: Apk, wanted: Wanted, size: string, clean: string): void {
  const java = readFileSync(join(clean, UNPACK), 'utf8');
  const problems = [...problemsOf(apk, wanted), ...sizeProblems(size, java)];
  if (problems.length > 0) throw new Error(problems.join('\n'));
}

/** Asks, and then uploads the site `first` and after it `second`, which has the new list. Gives if it is online. */
export async function putOnline(site: {
  readonly place: Place;
  readonly version: string;
  readonly signed: string;
  readonly released: string;
  readonly first: string;
  readonly second: string;
  readonly isYes: () => Promise<boolean>;
  /** Only a test does not wait. */
  readonly wait?: Parameters<typeof expectOnline>[2];
}): Promise<boolean> {
  const { place, version, signed, released, first, second, isYes, wait } = site;
  const hashes = [hashesOf(first), hashesOf(second)] as const;
  if (!(await isYes())) return false;
  say('Upload the files');
  await place.put(first);
  await expectOnline(place, hashes[0], wait);
  // From here on some phones may have it, so this number is used up.
  copyFileSync(signed, join(released, `${version}.apk`));
  say('Upload the list');
  await place.put(second);
  await expectOnline(place, hashes[1], wait);
  return true;
}

const UNPACK = 'android/app/src/main/java/app/dice/updates/Unpack.java';
/** What phones refuse, by the words of `unzip -Zt` and the numbers in `Unpack.java`. They would never get a version after that. */
export function sizeProblems(size: string, java: string): string[] {
  const [, files, bytes] = size.match(/(\d+) files?, (\d+) bytes uncompressed/) ?? [];
  const mostFiles = Number(java.match(/MOST_FILES = (\d+);/)?.[1]);
  const mostBytes = Number(java.match(/MOST_BYTES = (\d+) << 20;/)?.[1]) * 2 ** 20;
  const isFine = Number(files) <= mostFiles && Number(bytes) <= mostBytes;
  return isFine ? [] : [`Phones do not take web files of this size: ${size.trim()}`];
}

/** If what is online is right, and if the version before takes it at its real address. It changes nothing and needs no key. */
export const checkOnline = (values: Values, place: Omit<Place, 'put'>, commit: string) =>
  withTemporary((temporary) => checkIn(temporary, values, place, commit));

async function checkIn(
  temporary: string,
  values: Values,
  place: Omit<Place, 'put'>,
  commit: string,
): Promise<void> {
  const clean = exportTo(join(temporary, 'clean'), commit);
  const images = makeImages(clean);
  const latest = await place.look('latest');
  if (!latest) throw new Error('Nothing is online');
  const list = readList(latest.bytes, values.id, values.updateKey);
  say(`Version ${list.version} is online`);
  const files = await filesOf(place, list, temporary);
  const apk = files[list.apk.name] ?? '';
  const newest = await place.look(NEWEST_APK);
  if (!newest || hashOf(newest.bytes) !== list.apk.hash)
    throw new Error(`${NEWEST_APK} is another file`);
  const ours = (path: string) => {
    const { id, signers, side } = readApk(path, images.build);
    if (id !== values.id || signers.join() !== values.appKey)
      throw new Error(`${path} is not ours`);
    return side;
  };
  ours(apk);

  await openPhone(clean);
  const { version, before } = list;
  if (!before) return rehearseFirst(apk, version);
  const old = await place.look(`${before}.apk`);
  if (!old) throw new Error(`${before}.apk is gone`);
  const path = join(temporary, 'old.apk');
  writeFileSync(path, old.bytes);
  await rehearseUpdate({
    old: path,
    apk,
    version,
    isApk: ours(path) < list.side,
    games: 0,
    isOnline: true,
  });
}
