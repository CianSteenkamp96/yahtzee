import { execFileSync } from 'node:child_process';
import type { Page } from '@playwright/test';
import { chromium, expect } from '@playwright/test';
import { ACTIVITY, adb, inside, isOn, pidOf, shell } from '../../scripts/android/phone.ts';

export * from '../../scripts/android/phone.ts';

/** What tests do with the phone of `scripts/android/phone.sh` besides that, such as looking inside the page. */

const CONTAINER = process.env.ANDROID_PHONE ?? 'yahtzee-android-phone';
const PAGES = `http://127.0.0.1:${Number(process.env.ANDROID_PORT ?? 5470)}`;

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

/** Which Android it is, such as 37 for Android 17. */
export const android = () => Number(shell('getprop ro.build.version.sdk'));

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

/** Opens the app as a tap on its icon does, and gives the page that is in it. */
export async function openApp(id: string): Promise<Page> {
  shell(`am start -W -n ${id}/${ACTIVITY}`);
  return pageOf(id);
}

const socketOf = (id: string) => `webview_devtools_remote_${pidOf(id)}`;
/** If there is a page in the app, also one that stays empty. */
export const hasPage = (id: string) =>
  `${shell('su 0 cat /proc/net/unix')}\n`.includes(`${socketOf(id)}\n`);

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

/** What `grep` finds. While one screen takes over from another that can be nothing for a moment, so it looks again. */
const found = (command: string) =>
  shell(`for _ in $(seq 50); do ${command} && break; sleep 0.1; done`);

export const isInFront = (id: string) =>
  found('dumpsys activity activities | grep topResumedActivity').includes(id);

/** If the app keeps the screen on now. */
export const keepsScreenOn = (id: string) =>
  found('dumpsys window | grep mHoldScreenWindow').includes(` ${id}/`);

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
  found('dumpsys connectivity | grep "Active default network"').endsWith('none');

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
export const hasLightIcons = (id: string) => {
  const window = found(`dumpsys window windows | grep -A10 ' ${id}/'`);
  return window !== '' && !/LIGHT_STATUS_BARS|LIGHT_NAVIGATION_BARS/.test(window);
};

/** Calls `GameFilesPlugin.java` as the app does. */
export const askFiles = (page: Page, method: string, options: object = {}) =>
  page.evaluate(
    ([method, options]) =>
      (
        window as unknown as {
          Capacitor: { nativePromise(...call: unknown[]): Promise<Record<string, unknown>> };
        }
      ).Capacitor.nativePromise('GameFiles', method, options),
    [method, options] as const,
  );
export const textsOf = async (page: Page, names: readonly string[]) =>
  (await askFiles(page, 'read', { names })).texts as (string | null)[];
