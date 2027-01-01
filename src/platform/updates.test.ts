import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { keepUpToDate, worksOffline } from './updates.ts';

/** Everything that waits only for other code is done after this. */
const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

/** A browser with a service worker, in which the test decides what happens. */
function browser() {
  const worker = { postMessage: vi.fn() };
  const registration = Object.assign(new EventTarget(), {
    active: {} as object | null,
    waiting: null as typeof worker | null,
    update: vi.fn(async () => {}),
  });
  const workers = Object.assign(new EventTarget(), {
    controller: {} as object | null,
    register: vi.fn(async () => registration),
  });
  const page = Object.assign(new EventTarget(), { hidden: false });
  const windowEvents = new EventTarget();
  const reload = vi.fn();
  vi.stubGlobal('navigator', { serviceWorker: workers });
  vi.stubGlobal('document', page);
  vi.stubGlobal('location', { reload });
  vi.stubGlobal('addEventListener', windowEvents.addEventListener.bind(windowEvents));
  return {
    worker,
    registration,
    workers,
    reload,
    async hide(isHidden = true) {
      page.hidden = isHidden;
      page.dispatchEvent(new Event('visibilitychange'));
      await settled();
    },
    async takesOver() {
      registration.waiting = null;
      workers.controller = {};
      workers.dispatchEvent(new Event('controllerchange'));
      await settled();
    },
    async online() {
      windowEvents.dispatchEvent(new Event('online'));
      await settled();
    },
  };
}
const quiet = async () => true;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('a new version is asked to take over when the app is hidden and quiet, and then the page loads', async () => {
  const { registration, worker, reload, hide, takesOver } = browser();
  let isQuiet = false;
  keepUpToDate(async () => isQuiet);
  await settled();
  registration.waiting = worker;
  await hide();
  expect(worker.postMessage).not.toHaveBeenCalled();
  isQuiet = true;
  await hide(false);
  expect(worker.postMessage).not.toHaveBeenCalled();
  await hide();
  expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith('use');
  expect(reload).not.toHaveBeenCalled();
  await takesOver();
  expect(reload).toHaveBeenCalledOnce();
});

test('a player who came back keeps the page, until the next quiet moment', async () => {
  const { registration, worker, reload, hide, takesOver } = browser();
  let isQuiet = true;
  keepUpToDate(async () => isQuiet);
  await settled();
  registration.waiting = worker;
  await hide();
  await hide(false);
  await takesOver();
  expect(reload).not.toHaveBeenCalled();
  isQuiet = false;
  await hide();
  expect(reload).not.toHaveBeenCalled();
  isQuiet = true;
  await hide();
  expect(reload).toHaveBeenCalledOnce();
});

test('a player who comes back while the last move is being saved is left alone', async () => {
  const { registration, worker, hide } = browser();
  let answer = (_: boolean) => {};
  keepUpToDate(() => new Promise((resolve) => (answer = resolve)));
  await settled();
  registration.waiting = worker;
  await hide();
  await hide(false);
  answer(true);
  await settled();
  expect(worker.postMessage).not.toHaveBeenCalled();
});

test('a version that did not want to take over is asked again, and nothing loads in between', async () => {
  const { registration, worker, reload, hide } = browser();
  keepUpToDate(quiet);
  await settled();
  registration.waiting = worker;
  await hide();
  await hide(false);
  await hide();
  expect(worker.postMessage).toHaveBeenCalledTimes(2);
  expect(reload).not.toHaveBeenCalled();
});

test('a version that comes in while the app is hidden is used at once', async () => {
  const { registration, worker, hide } = browser();
  keepUpToDate(quiet);
  await hide();
  const installing = new EventTarget();
  registration.dispatchEvent(
    Object.assign(new Event('updatefound'), Object.assign(registration, { installing })),
  );
  registration.waiting = worker;
  installing.dispatchEvent(new Event('statechange'));
  await settled();
  expect(worker.postMessage).toHaveBeenCalledWith('use');
});

test('the first worker of a page does not load it again', async () => {
  const { workers, reload, hide, takesOver } = browser();
  workers.controller = null;
  keepUpToDate(quiet);
  await hide();
  await takesOver();
  await hide();
  expect(reload).not.toHaveBeenCalled();
});

test('it looks for a new version when the app is shown, at most once an hour', async () => {
  const { registration, hide } = browser();
  keepUpToDate(quiet);
  await settled();
  await hide(false);
  expect(registration.update).not.toHaveBeenCalled();
  vi.advanceTimersByTime(61 * 60_000);
  await hide(false);
  await hide(false);
  expect(registration.update).toHaveBeenCalledOnce();
});

test('a first visit that was cut off goes on when there is a connection', async () => {
  const { registration, workers, hide, online } = browser();
  registration.active = null;
  workers.register.mockRejectedValueOnce(new Error('Cut off'));
  keepUpToDate(quiet);
  await settled();
  await online();
  await hide(false);
  expect(workers.register).toHaveBeenCalledTimes(3);
});

test.each([
  ['the Android app', { isNativePlatform: () => true }, 0, true],
  ['a browser where that code is there too', { isNativePlatform: () => false }, 1, false],
  ['a browser', undefined, 1, false],
])('%s', async (_, Capacitor, times, works) => {
  const { workers } = browser();
  workers.controller = null;
  vi.stubGlobal('Capacitor', Capacitor);
  keepUpToDate(quiet);
  expect(workers.register).toHaveBeenCalledTimes(times);
  expect(await worksOffline()).toBe(works);
});

test('a browser without service workers is no problem', async () => {
  browser();
  vi.stubGlobal('navigator', {});
  keepUpToDate(quiet);
  expect(await worksOffline()).toBe(false);
});
