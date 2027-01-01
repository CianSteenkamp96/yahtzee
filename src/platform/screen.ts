import { Capacitor, registerPlugin } from '@capacitor/core';

/** Keeps the screen on while something happens, and a while after. */

/** Time to think. Then the phone's own time begins. */
const QUIET_MS = 5 * 60_000;

export type Screen = {
  /** Something happened, such as a touch or a roll. */
  stir(): void;
  /** The screen may go off. */
  stop(): void;
};

/** Says when the screen has to stay on, and when not any more. */
export function whileBusy(stayOn: (on: boolean) => void): Screen {
  let clock: ReturnType<typeof setTimeout> | null = null;
  const stop = () => {
    if (clock === null) return;
    clearTimeout(clock);
    clock = null;
    stayOn(false);
  };
  return {
    stir() {
      if (clock === null) stayOn(true);
      else clearTimeout(clock);
      clock = setTimeout(stop, QUIET_MS);
    },
    stop,
  };
}

/** In `ScreenPlugin.java`. A WebView has no certain way of its own. */
const androidScreen = registerPlugin<{ stayOn(options: { on: boolean }): Promise<void> }>('Screen');

export function screenOnThisDevice(): Screen {
  if (Capacitor.isNativePlatform()) return whileBusy((on) => void androidScreen.stayOn({ on }));
  let lock: Promise<WakeLockSentinel | null> = Promise.resolve(null);
  return whileBusy((on) => {
    // A browser can refuse, for example with a low battery. Then the screen goes off as usual.
    if (on) lock = navigator.wakeLock?.request('screen').catch(() => null) ?? lock;
    else lock.then((given) => given?.release());
  });
}
