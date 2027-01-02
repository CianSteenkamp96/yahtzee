import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { chromium, expect } from '@playwright/test';

/** The phone of `scripts/android/phone.sh`, with the app on it. */

const CONTAINER = process.env.ANDROID_PHONE ?? 'yahtzee-android-phone';
const PAGES = `http://127.0.0.1:${Number(process.env.ANDROID_PORT ?? 5470)}`;
const ACTIVITY = 'app.dice.MainActivity';

export const inside = (words: readonly string[], input?: Buffer) =>
  execFileSync('docker', ['exec', '-i', CONTAINER, ...words], { encoding: 'utf8', input });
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

/** Which Android it is, such as 37 for Android 17. */
export const android = () => Number(shell('getprop ro.build.version.sdk'));

/** Waits until the phone can be used. */
export async function isOn() {
  await expect
    .poll(
      () => inside(['sh', '-c', 'adb shell getprop sys.boot_completed 2>/dev/null || true']).trim(),
      {
        timeout: 240_000,
        intervals: [2000],
      },
    )
    .toBe('1');
  // It has no battery to save, and a screen that is off draws nothing. On a slow computer Android says that
  // its own apps do not answer, and that would catch the back button.
  shell('svc power stayon true; input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard');
  shell('settings put global hide_error_dialogs 1');
}

/** What is on the whole screen, as a PNG. */
export const picture = () =>
  execFileSync('docker', ['exec', CONTAINER, 'adb', 'exec-out', 'screencap', '-p'], {
    maxBuffer: 2 ** 26,
  });

/** The colour of one pixel of the whole screen, such as `#f43f18`. */
export function colourAt(x: number, y: number): string {
  const screen = execFileSync('docker', ['exec', CONTAINER, 'adb', 'exec-out', 'screencap'], {
    maxBuffer: 2 ** 26,
  });
  const [width, height] = [screen.readUInt32LE(0), screen.readUInt32LE(4)];
  const at = screen.length - (width * height - y * width - x) * 4;
  return `#${screen.subarray(at, at + 3).toString('hex')}`;
}

export const isRunning = (id: string) => pidOf(id) !== '';

const pidOf = (id: string) => shell(`pidof ${id} || true`);

/** Opens the app as a tap on its icon does, and gives the page that is in it. */
export async function openApp(id: string): Promise<Page> {
  shell(`am start -W -n ${id}/${ACTIVITY}`);
  return pageOf(id);
}

/** The same, without looking inside. */
export const start = (id: string) => void shell(`am start -W -n ${id}/${ACTIVITY}`);

const socketOf = (id: string) => `webview_devtools_remote_${pidOf(id)}`;
/** If there is a page in the app, also one that stays empty. */
export const hasPage = (id: string) =>
  `${shell('su 0 cat /proc/net/unix')}\n`.includes(`${socketOf(id)}\n`);

/** What is in the folder with versions. */
export const filesOf = (id: string) =>
  shell(`su 0 ls /data/user/0/${id}/no_backup/versions`).split('\n');
/** The versions that the app keeps, apart from the one in its APK. */
export const versionsOf = (id: string) => filesOf(id).filter((name) => /^\d+$/.test(name));

/** What Java said in the log about updates. */
export const warnings = () => shell('logcat -d -s Updates:W');
/** As if someone switched it on in the settings of Android. */
export const allowInstalling = (id: string) =>
  shell(`appops set ${id} REQUEST_INSTALL_PACKAGES allow`);
/** Calls `UpdatesPlugin.java` from a page that cannot do it itself. Playwright does not know browsers this old. */
export async function tellJava(method: string) {
  const id = shell('pm list packages -3').replace('package:', '');
  adb('forward', 'tcp:9222', `localabstract:${socketOf(id)}`);
  const [page] = await (await fetch(`${PAGES}/json`)).json();
  const socket = new WebSocket(new URL(new URL(page.webSocketDebuggerUrl).pathname, PAGES));
  await new Promise((resolve) => socket.addEventListener('open', resolve));
  const call = JSON.stringify({ callbackId: '1', pluginId: 'Updates', methodName: method });
  const expression = `androidBridge.postMessage(${JSON.stringify(call)})`;
  const answered = new Promise((resolve) => socket.addEventListener('message', resolve));
  socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression } }));
  await answered;
  socket.close();
}

/** What the app wrote down about the versions, such as failures. */
export const memoryOf = (id: string) =>
  shell(`su 0 cat /data/user/0/${id}/no_backup/versions/memory`);

/** The page that the app shows now. A test can only look inside an app that was built for that. */
export async function pageOf(id: string): Promise<Page> {
  await expect.poll(() => hasPage(id)).toBe(true);
  const socket = socketOf(id);
  adb('forward', 'tcp:9222', `localabstract:${socket}`);
  const browser = await chromium.connectOverCDP(PAGES, { noDefaults: true });
  const page = browser.contexts()[0]?.pages()[0];
  if (!page) throw new Error('There is no page in the app');
  page.setDefaultTimeout(20_000);
  await page.getByRole('main').waitFor();
  return page;
}

/** Lets go of the page. It stays as it is. */
export const lookAway = (page: Page) => page.context().browser()?.close();

/** Ends the app at once, as Android does when it needs the memory. Nothing of it can still be saved. */
export const kill = (id: string) => shell(`am force-stop ${id}`);

export const isInFront = (id: string) =>
  shell('dumpsys activity activities | grep topResumedActivity').includes(id);

/** If the app keeps the screen on now. */
export const keepsScreenOn = (id: string) =>
  shell('dumpsys window | grep mHoldScreenWindow').includes(` ${id}/`);

export const pressBack = () => shell('input keyevent KEYCODE_BACK');

/** Touches the middle of the screen. */
export const touch = () => shell('input tap 540 1200');

/** Moves the phone itself, so the whole way from the sensor to the page is tried. */
export function shakePhone() {
  // Straight to the emulator, because `adb` takes too long for each move.
  const moves = [25, -25, 25, -25, 25, 0].map(
    (pull) => `echo sensor set acceleration ${pull}:9.8:0 >&3; sleep 0.1`,
  );
  const token = 'echo "auth $(cat ~/.emulator_console_auth_token)" >&3';
  inside(['bash', '-c', ['exec 3<>/dev/tcp/127.0.0.1/5554', token, ...moves].join('; ')]);
}

/** When and how long the motor of the phone last ran for the app, or nothing. Remembers earlier tests too. */
export const lastVibration = (id: string) =>
  shell(`dumpsys vibrator_manager | grep 'finished' | grep '${id}' | tail -1`);

/** If Android is playing sound of the app now. */
export const isPlaying = (id: string) =>
  shell(`dumpsys audio | grep 'AudioPlaybackConfiguration' || true`)
    .split('\n')
    .some((line) => line.includes(`/${pidOf(id)} `) && line.includes('state:started'));

/** Turns everything that connects the phone off or on. */
export const setOffline = (isOffline: boolean) =>
  shell(`cmd connectivity airplane-mode ${isOffline ? 'enable' : 'disable'}`);
export const isOffline = () =>
  shell('dumpsys connectivity | grep "Active default network"').endsWith('none');

/** Kills only the page in the app, as Android does when it has too little memory. */
export const crashPage = () =>
  // Android keeps only the end of `...SandboxedProcessService0:0`. It can start a moment later than the app.
  expect.poll(() => shell('su 0 pkill -9 ocessService0:; echo $?')).toBe('0');

export async function restart() {
  adb('reboot');
  adb('wait-for-disconnect');
  adb('wait-for-device');
  await isOn();
}

/** Everything that is on the screen now, also of Android itself: its text and where its middle is. */
function parts() {
  const xml = inside([
    'adb',
    'exec-out',
    'uiautomator dump /data/local/tmp/screen.xml >/dev/null 2>&1; cat /data/local/tmp/screen.xml',
  ]);
  return [...xml.matchAll(/<node [^>]*>/g)].map(([node]) => {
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
}

/** All text on the screen, as a screen reader finds it. */
export const text = () =>
  parts()
    .map((part) => part.text)
    .join(' ');

/** Taps something of Android, as a finger does. Without `text` it is the switch on the screen. */
export async function tap(text?: string | RegExp) {
  const isIt = (found: string) =>
    text instanceof RegExp ? text.test(found) : found.toLowerCase() === text?.toLowerCase();
  const wanted = () => parts().find((part) => (text ? isIt(part.text) : part.isSwitch));
  await expect.poll(wanted, { timeout: 30_000 }).toBeTruthy();
  const { x, y } = wanted() ?? { x: 0, y: 0 };
  shell(`input tap ${x} ${y}`);
}

/** The version code that Android knows. */
export const versionCode = (id: string) =>
  Number(shell(`dumpsys package ${id} | grep -m1 versionCode`).match(/versionCode=(\d+)/)?.[1]);

/** The date of the phone, as `date` in a shell wants it. */
export function setDate(date: string) {
  // Android would put it right within a second.
  shell('settings put global auto_time 0');
  shell(`su 0 date ${date}`);
}
export function resetDate() {
  shell(`su 0 date @${Math.round(Date.now() / 1000)}`);
  shell('settings put global auto_time 1');
}

/** How large Android writes, where 1 is as usual. The screen is 360 wide then, as on a small phone. */
export function setText(size: number) {
  shell(size === 1 ? 'wm density reset' : 'wm density 480');
  shell(`settings put system font_scale ${size}`);
}

/** What the camera hides, as on a phone with a large one in the middle. */
export const setCamera = (isThere: boolean) =>
  shell(
    `cmd overlay ${isThere ? 'enable' : 'disable'} com.android.internal.display.cutout.emulation.tall`,
  );

/** The dark mode of Android. The app has its own colours, and only notices that something changed. */
export const setNight = (isNight: boolean) => shell(`cmd uimode night ${isNight ? 'yes' : 'no'}`);

/** If the time and the buttons of Android are light, for a dark page. */
export const hasLightIcons = (id: string) =>
  !/LIGHT_STATUS_BARS|LIGHT_NAVIGATION_BARS/.test(
    shell(`dumpsys window windows | grep -A10 ' ${id}/'`),
  );
