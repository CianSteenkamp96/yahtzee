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
import { problemsOf, readApk, wantedIn } from './apk.ts';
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
  const kept = readdirSync(released).flatMap((name) => /^([\d.]+)\.apk$/.exec(name)?.[1] ?? []);
  const before = await listOf(place, values, isFirst);
  const problem = stepProblem(version, [...kept, ...(before ? [before.version] : [])]);
  if (problem) throw new Error(problem);
  if (before && wanted.side < before.side) {
    throw new Error(`The Android side is number ${wanted.side}, and online it is ${before.side}`);
  }
  console.log(before ? `Version ${before.version}` : 'Nothing');
  mkdirSync(at('before'));
  const filesBefore = before ? await filesOf(place, before, at('before')) : {};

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
  const problems = problemsOf(apk, { ...wanted, signer: values.appKey });
  const size = ask(jobs.takeWeb(images, work));
  problems.push(...sizeProblems(size, readFileSync(join(clean, UNPACK), 'utf8')));
  if (problems.length > 0) throw new Error(problems.join('\n'));

  say('Sign the list');
  const list: List = {
    version,
    side: wanted.side,
    android: apk.lowestAndroid,
    before: before?.version ?? null,
    web: itemOf(`${version}.zip`, readFileSync(join(work, 'web.zip'))),
    apk: itemOf(`${version}.apk`, readFileSync(signed)),
  };
  writeFileSync(join(work, 'lines'), linesOf(list, values.id, commit));
  run(jobs.signList(images, clean, keys, work));
  // With the key in the app itself: that one decides on a phone.
  const { version: read } = readList(readFileSync(join(work, 'latest')), apk.id, apk.updateKey);
  if (read !== version) throw new Error('The list has another version');

  const files = {
    ...filesBefore,
    [list.web.name]: join(work, 'web.zip'),
    [list.apk.name]: signed,
  };
  const now = { latest: join(work, 'latest'), [NEWEST_APK]: signed };
  // First what is new, next to what is there. A list never names a file that is not online yet.
  const then = before ? await changingFiles(place, before, at('before')) : {};
  makeSite(at('first'), { ...files, ...then }, settings);
  makeSite(at('second'), { ...files, ...now }, settings);
  const hashes = [hashesOf(at('first')), hashesOf(at('second'))] as const;

  say('Rehearse it');
  await openPhone(clean);
  leadTo(at('second/files'), values.updateAddress, clean);
  const olds = new Map<string, string>();
  const oldest = kept.sort((one, other) => codeOf(one) - codeOf(other))[0];
  if (before) olds.set(before.version, filesBefore[before.apk.name] ?? '');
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
  if (!(await order.isYes(version, summary))) return { version, isOnline: false };

  say('Upload the files');
  await place.put(at('first'));
  await expectOnline(place, hashes[0]);
  // From here on some phones may have it, so this number is used up.
  copyFileSync(signed, join(released, `${version}.apk`));
  say('Upload the list');
  await place.put(at('second'));
  await expectOnline(place, hashes[1]);
  return { version, isOnline: true };
}

const kilo = (bytes: number) => `${Math.round(bytes / 1000)} kB`;

/** The list that is online, or `null` when there is none and that is right. */
async function listOf(place: Place, values: Values, isFirst: boolean): Promise<List | null> {
  const found = await place.look('latest');
  if (isFirst && found)
    throw new Error('There is a version online already, so this is not the first');
  if (isFirst) return null;
  if (!found) throw new Error('Nothing is online. Only for the very first version, add --first');
  return readList(found.bytes, values.id, values.updateKey);
}

/** `latest` and the newest APK as they are online now. */
async function changingFiles(place: Place, before: List, folder: string) {
  const latest = await place.look('latest');
  if (!latest) throw new Error('`latest` is gone');
  writeFileSync(join(folder, 'latest'), latest.bytes);
  return { latest: join(folder, 'latest'), [NEWEST_APK]: join(folder, before.apk.name) };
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
