/** New versions, and playing without a connection. This is the browser version. See decision 0013. */

const HOUR = 60 * 60_000;

/** The Android app has its own updates. Capacitor's code can also be there in a browser. */
const isAndroidApp = () =>
  (
    globalThis as { Capacitor?: { isNativePlatform?(): boolean } }
  ).Capacitor?.isNativePlatform?.() === true;

/**
 * Stores the app on the device, looks for new versions, and uses one only when nobody notices: the app is
 * hidden, and `isQuiet` says that nothing is going on and everything is saved.
 */
export function keepUpToDate(isQuiet: () => Promise<boolean>): void {
  const workers = isAndroidApp() ? undefined : navigator.serviceWorker;
  if (!workers) return;
  let registration: ServiceWorkerRegistration | null = null;
  let lookedAt = 0;
  let hasWorker = workers.controller !== null;
  /** If another version took over from the one that this page belongs to. */
  let isOld = false;

  async function goOn() {
    if (!isOld && !registration?.waiting) return;
    // Someone can come back while we wait for the answer.
    if (!document.hidden || !(await isQuiet()) || !document.hidden) return;
    if (isOld) location.reload();
    else registration?.waiting?.postMessage('use');
  }

  function found() {
    registration?.installing?.addEventListener('statechange', goOn);
  }

  async function look() {
    const isStored = Boolean(registration?.active);
    if (isStored && performance.now() - lookedAt < HOUR) return;
    lookedAt = performance.now();
    try {
      if (isStored) {
        await registration?.update();
      } else {
        // Again after a visit that was cut off.
        registration = (await workers?.register('/sw.js', { updateViaCache: 'none' })) ?? null;
        registration?.addEventListener('updatefound', found);
      }
    } catch {
      // No connection, or the browser does not want to. The app works, and we try again later.
    }
  }

  workers.addEventListener('controllerchange', () => {
    isOld = hasWorker;
    hasWorker = true;
    void goOn();
  });
  document.addEventListener('visibilitychange', () => void (document.hidden ? goOn() : look()));
  addEventListener('online', look);
  void look();
}

/** If everything that the app needs is on this device. */
export async function worksOffline(): Promise<boolean> {
  if (isAndroidApp()) return true;
  const worker = navigator.serviceWorker?.controller;
  if (!worker) return false;
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => {
      resolve(data === true);
      port1.close();
    };
    worker.postMessage('complete', [port2]);
  });
}
