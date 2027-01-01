import { afterEach, expect, test, vi } from 'vitest';
import { keepStorage } from './keep-storage.ts';

function browser({ fromHomeScreen = false, isKept = false } = {}) {
  const events = new EventTarget();
  const persist = vi.fn(async () => true);
  vi.stubGlobal('navigator', { storage: { persisted: async () => isKept, persist } });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: fromHomeScreen && query === '(display-mode: standalone)',
  }));
  vi.stubGlobal('addEventListener', events.addEventListener.bind(events));
  return { persist, install: () => events.dispatchEvent(new Event('appinstalled')) };
}
const settled = () => new Promise<void>((resolve) => setImmediate(resolve));
afterEach(() => vi.unstubAllGlobals());

test('in a tab nothing is asked until the app is put on the home screen', async () => {
  const { persist, install } = browser();
  keepStorage();
  await settled();
  expect(persist).not.toHaveBeenCalled();
  install();
  await settled();
  expect(persist).toHaveBeenCalledOnce();
});

test('opened from the home screen it asks, unless the games are kept already', async () => {
  const asks = browser({ fromHomeScreen: true });
  keepStorage();
  await settled();
  expect(asks.persist).toHaveBeenCalledOnce();
  const kept = browser({ fromHomeScreen: true, isKept: true });
  keepStorage();
  await settled();
  expect(kept.persist).not.toHaveBeenCalled();
});

test('a browser that cannot or will not is no problem', async () => {
  browser({ fromHomeScreen: true });
  vi.stubGlobal('navigator', {});
  expect(keepStorage).not.toThrow();
  const persisted = () => Promise.reject(new TypeError('No storage'));
  vi.stubGlobal('navigator', { storage: { persisted } });
  keepStorage();
  await settled();
});
