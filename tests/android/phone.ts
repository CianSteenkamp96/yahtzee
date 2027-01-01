import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { chromium, expect } from '@playwright/test';

/** The phone of `scripts/android/phone.sh`, with the app on it. */

const CONTAINER = 'yahtzee-android-phone';
const PAGES = `http://127.0.0.1:${Number(process.env.ANDROID_PORT ?? 5470)}`;
const ACTIVITY = 'app.dice.MainActivity';

const inside = (words: readonly string[], input?: Buffer) =>
  execFileSync('docker', ['exec', '-i', CONTAINER, ...words], { encoding: 'utf8', input });
export const adb = (...words: string[]) => inside(['adb', ...words]);
export const shell = (command: string) => adb('shell', command).trim();

/** Puts the app on the phone, without anything of an earlier test, and gives its id. */
export function install(apk: string): string {
  inside(['sh', '-c', 'cat > /tmp/app.apk'], readFileSync(apk));
  const packages = () => shell('pm list packages -3').split('\n');
  for (const line of packages().filter(Boolean)) adb('uninstall', line.replace('package:', ''));
  adb('install', '/tmp/app.apk');
  return (packages()[0] ?? '').replace('package:', '');
}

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
}

const pidOf = (id: string) => shell(`pidof ${id} || true`);

/** Opens the app as a tap on its icon does, and gives the page that is in it. */
export async function openApp(id: string): Promise<Page> {
  shell(`am start -W -n ${id}/${ACTIVITY}`);
  return pageOf(id);
}

/** The page that the app shows now. A test can only look inside an app that was built for that. */
export async function pageOf(id: string): Promise<Page> {
  const socket = `webview_devtools_remote_${pidOf(id)}`;
  await expect.poll(() => shell('cat /proc/net/unix')).toContain(socket);
  adb('forward', 'tcp:9222', `localabstract:${socket}`);
  const browser = await chromium.connectOverCDP(PAGES, { noDefaults: true });
  const page = browser.contexts()[0]?.pages()[0];
  if (!page) throw new Error('There is no page in the app');
  await page.getByRole('main').waitFor();
  return page;
}

/** Ends the app at once, as Android does when it needs the memory. Nothing of it can still be saved. */
export const kill = (id: string) => shell(`am force-stop ${id}`);

export const isInFront = (id: string) =>
  shell('dumpsys activity activities | grep -m1 topResumedActivity').includes(id);

/** If the app keeps the screen on now. */
export const keepsScreenOn = (id: string) =>
  shell(`dumpsys window windows | grep -A30 ' ${id}/' | grep -c KEEP_SCREEN_ON || true`) !== '0';

export const pressBack = () => shell('input keyevent KEYCODE_BACK');

/** Moves the phone itself, so the whole way from the sensor to the page is tried. */
export function shakePhone() {
  const moves = [25, -25, 25, -25, 25, 0].map(
    (pull) => `adb emu sensor set acceleration ${pull}:9.8:0`,
  );
  inside(['sh', '-c', moves.join(' && ')]);
}

/** When the motor of the phone was last started by the app, or nothing. */
export const lastVibration = (id: string) =>
  shell(`dumpsys vibrator_manager | grep 'finished' | grep ' ${id} ' | tail -1`);

/** If Android is playing sound of the app now. */
export const isPlaying = (id: string) =>
  shell(`dumpsys audio | grep 'AudioPlaybackConfiguration' || true`)
    .split('\n')
    .some((line) => line.includes(`/${pidOf(id)} `) && line.includes('state:started'));

/** Turns everything that connects the phone off or on. */
export const setOffline = (isOffline: boolean) =>
  shell(`cmd connectivity airplane-mode ${isOffline ? 'enable' : 'disable'}`);

/** Kills only the page in the app, as Android does when it has too little memory. */
export const crashPage = (id: string) =>
  shell(
    `su 0 sh -c 'kill -9 $(pgrep -f "webview:sandboxed|webview_service:sandboxed")'; pidof ${id}`,
  );

export async function restart() {
  adb('reboot');
  adb('wait-for-disconnect');
  adb('wait-for-device');
  await isOn();
}

/** What the camera hides, as on a phone with a large one in the middle. */
export const setCamera = (isThere: boolean) =>
  shell(
    `cmd overlay ${isThere ? 'enable' : 'disable'} com.android.internal.display.cutout.emulation.tall`,
  );

/** If the time and the buttons of Android are light, for a dark page. */
export const hasLightIcons = (id: string) => {
  const looks = shell(`dumpsys window windows | grep -A30 ' ${id}/' | grep -m1 apr=`);
  return !looks.includes('LIGHT_STATUS_BARS') && !looks.includes('LIGHT_NAVIGATION_BARS');
};
