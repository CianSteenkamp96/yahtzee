import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * The phone of `scripts/android/phone.sh`, used from the outside, so this works with every app. It uses no package, because
 * `release.ts` runs it where the keys are. `tests/android/phone.ts` adds what looks inside the page.
 */

const container = () => process.env.ANDROID_PHONE ?? 'yahtzee-android-phone';
export const ACTIVITY = 'app.dice.MainActivity';

export type Part = {
  readonly text: string;
  readonly isSwitch: boolean;
  readonly x: number;
  readonly y: number;
};

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Looks again and again. Fails with `what` when it does not come. */
export async function until<Found>(
  look: () => Found,
  what: string,
  seconds = 60,
): Promise<NonNullable<Found>> {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    const found = look();
    if (found) return found;
    if (Date.now() > end) {
      throw new Error(`This did not come: ${what}. On the screen: ${text().replace(/\s+/g, ' ')}`);
    }
    await sleep(500);
  }
}

export const inside = (words: readonly string[], input?: Buffer) =>
  execFileSync('docker', ['exec', '-i', container(), ...words], { encoding: 'utf8', input });
export const adb = (...words: string[]) => inside(['adb', ...words]);
export const shell = (command: string) => adb('shell', command).trim();

/** Puts the app on the phone, without anything of an earlier test, and gives its id. */
export function install(apk: string): string {
  inside(['sh', '-c', 'cat > /tmp/app.apk'], readFileSync(apk));
  const packages = () => shell('pm list packages -3').split('\n');
  const before = packages().filter(Boolean);
  for (const line of before) adb('uninstall', line.replace('package:', ''));
  // A second later Android 14 ends what is left of it, and then also an app that has just started.
  if (before.length > 0) shell('sleep 2');
  adb('install', '/tmp/app.apk');
  return (packages()[0] ?? '').replace('package:', '');
}

/** Puts an app on top of the one that is there, as someone does by hand. */
export function installOnTop(apk: string) {
  inside(['sh', '-c', 'cat > /tmp/app.apk'], readFileSync(apk));
  adb('install', '-r', '/tmp/app.apk');
}

/** Waits until the phone can be used. */
export async function isOn() {
  const command = 'adb shell getprop sys.boot_completed 2>/dev/null || true';
  await until(() => inside(['sh', '-c', command]).trim() === '1', 'The phone is on', 240);
  // It has no battery to save, and a screen that is off draws nothing. On a slow computer Android says that
  // its own apps do not answer, and that would catch the back button.
  shell('svc power stayon true; input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard');
  shell('settings put global hide_error_dialogs 1');
}

/** What is on the whole screen, as a PNG. */
export const picture = () =>
  execFileSync('docker', ['exec', container(), 'adb', 'exec-out', 'screencap', '-p'], {
    maxBuffer: 2 ** 26,
  });

export const pidOf = (id: string) => shell(`pidof ${id} || true`);

/** The same, without looking inside. */
export const start = (id: string) => void shell(`am start -W -n ${id}/${ACTIVITY}`);

/** Ends the app at once, as Android does when it needs the memory. Nothing of it can still be saved. */
export const kill = (id: string) => shell(`am force-stop ${id}`);

/** What is in the folder with versions. */
export const filesOf = (id: string) =>
  shell(`su 0 ls /data/user/0/${id}/no_backup/versions`).split('\n');
/** The versions that the app keeps, apart from the one in its APK. */
export const versionsOf = (id: string) => filesOf(id).filter((name) => /^\d+$/.test(name));

/** If this version has worked here. */
export const isReady = (id: string, version: number) =>
  shell(`su 0 ls /data/user/0/${id}/no_backup/versions/${version}`).split('\n').includes('ready');

/** The games in the second copy, with what was not written to the end. */
export const gamesOf = (id: string) =>
  shell(`su 0 ls /data/user/0/${id}/no_backup/games 2>/dev/null || true`).split('\n');

/** What Java said in the log about updates. */
export const warnings = () => shell('logcat -d -s Updates:W');
/** As if someone switched it on in the settings of Android. */
export const allowInstalling = (id: string) =>
  shell(`appops set ${id} REQUEST_INSTALL_PACKAGES allow`);

/** What the app wrote down about the versions, such as failures. */
export const memoryOf = (id: string) =>
  shell(`su 0 cat /data/user/0/${id}/no_backup/versions/memory`);

export const pressBack = () => shell('input keyevent KEYCODE_BACK');

/** Everything that is on the screen now, also of Android itself: its text and where its middle is. */
const parts = () =>
  partsIn(
    inside([
      'adb',
      'exec-out',
      ': > /data/local/tmp/screen.xml; uiautomator dump /data/local/tmp/screen.xml >/dev/null 2>&1; cat /data/local/tmp/screen.xml',
    ]),
  );

/** The same, in what Android says about the screen. */
export const partsIn = (xml: string): Part[] =>
  [...xml.matchAll(/<node [^>]*>/g)].map(([node]) => {
    const of = (name: string) => node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? '';
    const [left = 0, top = 0, right = 0, bottom = 0] =
      of('bounds').match(/\d+/g)?.map(Number) ?? [];
    return {
      text: of('text') || of('content-desc'),
      isSwitch: of('checkable') === 'true',
      x: (left + right) / 2,
      y: (top + bottom) / 2,
    };
  });

/** All text on the screen, as a screen reader finds it. */
export const text = () =>
  parts()
    .map((part) => part.text)
    .join(' ');

const isIt = (wanted: string | RegExp) => (found: string) =>
  wanted instanceof RegExp ? wanted.test(found) : found.toLowerCase() === wanted.toLowerCase();

/** The phone of `start-emulator.sh` is 2400 high, and Back, Home and Recents take the last 126. The page goes on behind them. */
const BUTTONS = 2400 - 126;
/** What a finger can reach. The page also tells what is further down, without a place. */
export const visibleIn = (all: readonly Part[]) =>
  all.filter(({ x, y }) => x > 0 && y > 0 && y < BUTTONS);
/** What is on the screen now. */
export const visible = () => visibleIn(parts());
export const tapOn = ({ x, y }: Part) => void shell(`input tap ${x} ${y}`);
/** Shows what is further down. */
export const swipeUp = () => void shell('input swipe 540 1800 540 600 200; sleep 1');

const isPart = (text?: string | RegExp) => (part: Part) =>
  text ? isIt(text)(part.text.trim()) : part.isSwitch;

/** Taps something, as a finger does. Without `text` it is the switch on the screen. */
export async function tap(text?: string | RegExp) {
  tapOn(await until(() => visible().find(isPart(text)), `${text ?? 'a switch'}`, 30));
}

/** So many times it sees the same page before it taps again. A look takes seconds, so this is about half a minute. */
const SAME = 8;
/**
 * The same, for what leads to another page. On a slow phone a tap can get lost. Then the page stays, and only
 * then it taps again, twice at most. Only a test gives `phone`.
 */
export async function tapAway(
  text: string | RegExp,
  phone = { look: visible, tapOn, wait: () => sleep(1000) },
) {
  const isWanted = isPart(text);
  const button = await until(() => phone.look().find(isWanted), `${text}`, 30);
  phone.tapOn(button);
  let same = 0;
  for (let looks = 0; looks < 10 * SAME && same < 3 * SAME; looks++) {
    await phone.wait();
    const parts = phone.look();
    const still = parts.find(isWanted);
    if (still) {
      same++;
      if (same === SAME || same === 2 * SAME) {
        console.log(`  a tap on ${text} did nothing, so it taps again`);
        phone.tapOn(still);
      }
      // Without any text Android could not read the screen, so that says nothing.
    } else if (parts.some((part) => part.text.trim())) return;
  }
  throw new Error(`Nothing happened after a tap on ${text}`);
}

/** The version code that Android knows. While it changes the app there can be none for a moment. */
export const versionCode = (id: string) =>
  Number(
    shell(`dumpsys package ${id} | grep -m1 versionCode || true`).match(/versionCode=(\d+)/)?.[1],
  );
