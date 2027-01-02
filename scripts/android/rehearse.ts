/**
 * Tries a version as people get it, on a phone that is thrown away: the real old app finds the real new version, and the games are
 * still there. Nobody can look into these apps, so it only uses the screen, and the files of the app to see what came in.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { codeOf } from './latest.ts';
import * as phone from './phone.ts';

/** A new version has 30 seconds to be ready, see decision 0015. Then the one before it needs a few more to come back. */
const TRIAL = 45;
const PLACE = '/tmp/rehearsal';
const sleep = (seconds: number) => void phone.shell(`sleep ${seconds}`);
const step = (text: string) => console.log(`  ${text}`);

/** Starts a phone of its own. `clean` has the files of the commit. */
export async function openPhone(clean: string) {
  // Each process has its own. Or a practice would throw away the phone of a release that is going on.
  const name = `yahtzee-release-phone-${process.pid}`;
  process.env.ANDROID_PHONE = name;
  // Docker picks a free one.
  process.env.ANDROID_PORT = '0';
  // Not with `phone.sh stop`: by then its folder is gone.
  process.on('exit', () => spawnSync('docker', ['rm', '--force', name]));
  execFileSync(join(clean, 'scripts/android/phone.sh'), { stdio: 'inherit' });
  await phone.isOn();
}

/** From now on this phone gets new versions from `files`, as if they were online at `address`. */
export function leadTo(files: string, address: string, clean: string) {
  phone.inside(['mkdir', '-p', `${PLACE}/files`]);
  const put = (from: string, name: string) =>
    phone.inside(['sh', '-c', 'cat > "$1"', 'sh', `${PLACE}/${name}`], readFileSync(from));
  for (const name of readdirSync(files)) put(join(files, name), `files/${name}`);
  put(join(clean, 'tests/android/Site.java'), 'Site.java');
  put(join(clean, 'scripts/android/lead.sh'), 'lead.sh');
  phone.inside(['sh', `${PLACE}/lead.sh`, new URL(address).hostname]);
}
/** If the phone can reach the site that it was led to. */
const connect = (isOn: boolean) =>
  phone.adb('reverse', ...(isOn ? ['tcp:443', 'tcp:8443'] : ['--remove-all']));

type Update = {
  /** The APK that someone has. */
  readonly old: string;
  readonly apk: string;
  readonly version: string;
  /** It needs the APK, and not only the web files. */
  readonly isApk: boolean;
  /** How many whole games someone played before. */
  readonly games: number;
  /** It is online for real. Then the phone was not led anywhere. */
  readonly isOnline?: boolean;
};

/** Someone with an old APK played, and then gets the new version from inside the app. */
export async function rehearseUpdate({ old, apk, version, isApk, games, isOnline }: Update) {
  const id = phone.install(old);
  if (!isOnline) connect(false);
  phone.start(id);
  step(`plays ${games} whole games and a turn`);
  await play(games);
  const before = await look(id);

  if (!isOnline) connect(true);
  again(id);
  const code = codeOf(version);
  const name = isApk ? `app-${code}.apk` : `${code}`;
  await phone.until(() => phone.filesOf(id).includes(name), `the app gets ${version}`, 180);
  step(`got ${version}`);
  if (isApk) await installUpdate(id, code);
  again(id);
  await staysOn(id, version, before);

  if (isApk) return;
  // Someone can also put the APK on top, such as for a phone where something is wrong.
  phone.installOnTop(apk);
  again(id);
  await expectVersion(version, 'with the APK on top');
  await expectSame(id, before);
  step('the same with the APK on top');
}

/** Someone who never had the app. It must accept our list, or it could never get a version after this one. */
export async function rehearseFirst(apk: string, version: string) {
  phone.shell('logcat -c');
  const id = phone.install(apk);
  phone.start(id);
  await play(0);
  const before = await look(id);
  await phone.until(
    () => /^searched=[1-9]/m.test(phone.memoryOf(id)),
    'the app reads the list',
    90,
  );
  const problems = phone
    .warnings()
    .split('\n')
    .filter((line) => line.includes(' W '))
    .join('\n');
  if (problems) throw new Error(`The new app does not accept the list:\n${problems}`);
  await staysOn(id, version, before);
}

const again = (id: string) => {
  phone.kill(id);
  phone.start(id);
};

/** Says yes to the questions of the app and of Android. */
async function installUpdate(id: string, code: number) {
  await phone.tap('Allow updates');
  await phone.tap();
  phone.pressBack();
  phone.start(id);
  await phone.tap('Update');
  // Its button has the same name as that of Android.
  await phone.until(() => !phone.text().includes('Statistics'), 'the question of Android');
  await phone.tap('Update');
  await phone.until(() => phone.versionCode(id) === code, 'Android installs it', 90);
  sleep(3);
}

/** It runs longer than a trial takes, also after a restart, and everything is as it was. */
async function staysOn(id: string, version: string, before: Kept) {
  sleep(TRIAL);
  for (const when of ['after a while', 'after a restart']) {
    if (phone.memoryOf(id).includes(`failed.${codeOf(version)}=`)) {
      throw new Error(`${version} did not start`);
    }
    await expectVersion(version, when);
    again(id);
  }
  await expectSame(id, before);
  step(`${version} stays on, with the same game and statistics`);
}

async function expectSame(id: string, before: Kept) {
  const now = await look(id);
  for (const page of ['game', 'statistics'] as const) {
    if (numbersIn(now[page]) !== numbersIn(before[page])) {
      throw new Error(`The ${page} changed.\nBefore: ${before[page]}\nAfter: ${now[page]}`);
    }
  }
}

async function expectVersion(version: string, when: string) {
  const about = await phone.until(openAbout, 'About', 90);
  if (!runs(about, version)) throw new Error(`About does not say ${version} ${when}: ${about}`);
  phone.pressBack();
  sleep(1);
  phone.pressBack();
}

/** Does one step to About, and gives its text once it is there. On a slow phone a tap can miss, so it looks again after each. */
function openAbout(): string | null {
  const parts = phone.visible();
  const words = parts.map(({ text }) => text.trim());
  if (words.some((one) => /\bVersion \d\S*$/.test(one))) return `${words.join(' ')} `;
  const find = (wanted: string) => parts[words.indexOf(wanted)];
  // The start has a link to the settings, and those have one to About, further down.
  const link = find('About') ?? (find('Statistics') && find('Settings'));
  if (!link) phone.swipeUp();
  else {
    phone.tapOn(link);
    // Or the next look still sees the page from before, and taps on the new one.
    sleep(2);
  }
  return null;
}

/** About can also name a version that did not start, or one that is still to come. */
export const runs = (about: string, version: string) =>
  about.includes(`Version ${version} `) &&
  !['did not start', 'is here'].some((end) => about.includes(`Version ${version} ${end}`));

type Kept = { readonly game: string; readonly statistics: string };
/** What someone would miss, after opening the app again. */
async function look(id: string): Promise<Kept> {
  again(id);
  const read = async (link: RegExp, isThere: RegExp) => {
    await phone.tap(link);
    await phone.until(() => isThere.test(phone.text()), `the page behind ${link}`);
    sleep(2);
    const text = phone.text().replace(/\s+/g, ' ').trim();
    phone.pressBack();
    sleep(1);
    return text;
  };
  const game = await read(/^Go on/, /Bonus:/);
  return { game, statistics: await read(/^Statistics/, /Back/) };
}
/** Words can be others in a new version. */
const numbersIn = (text: string) => (text.match(/\d+(\.\d+)?/g) ?? []).join(' ');

/** Plays whole games against the bot, and then one turn of the next, until it is our turn again. */
async function play(games: number) {
  await phone.tapAway(/^Play\b/);
  for (let game = 0; game < games; game++) {
    await phone.until(() => hasEnded(), 'the end of a game', 600);
    await phone.tapAway('Same game again');
  }
  let hasScored = false;
  await phone.until(
    () => {
      const { find, isOurs } = table();
      if (hasScored) return isOurs && find(/3 rolls left/);
      const score = isOurs && find(/^Score \d+/);
      const next = score || (isOurs && find(/, worth \d+/)) || (isOurs && find(/^Roll\b/));
      if (next) phone.tapOn(next);
      hasScored = Boolean(score);
      return false;
    },
    'a turn and the one of the bot',
    180,
  );
}

function table() {
  const parts = phone.visible().map((part) => ({ ...part, text: part.text.trim() }));
  const find = (wanted: RegExp) => parts.find(({ text }) => wanted.test(text));
  const words = parts.map(({ text }) => text).join(' ');
  return { find, isOurs: /\bYou\s+Round/.test(words), isLastRound: /\bRound\s+13\b/.test(words) };
}

/** Does one thing in a game, and says if it is over. Each look takes seconds, so it taps more than it looks. */
function hasEnded(): boolean {
  const { find, isOurs, isLastRound } = table();
  if (find(/^Same game again/)) return true;
  // One button rolls, scores, and makes the bot hurry. So these taps end our turn, and may also begin the next one.
  const button = find(/^(Roll|Faster|Score \d+|Choose)/);
  const row = isOurs && find(/, worth \d+/);
  if (row) phone.tapOn(row);
  if (button) {
    const { x, y } = button;
    // In the last round the next tap could already be for another game.
    const times = isLastRound ? '1' : '1 2 3 4 5 6 7 8';
    phone.shell(`for _ in ${times}; do sleep 0.3; input tap ${x} ${y}; done`);
  }
  return false;
}
