import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { screenOnThisDevice, whileBusy } from './screen.ts';

const MINUTE = 60_000;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** What the screen was told, in order. */
function told() {
  const calls: boolean[] = [];
  return { calls, screen: whileBusy((on) => calls.push(on)) };
}

test('the screen stays on until nothing happened for 5 minutes', () => {
  const { calls, screen } = told();
  screen.stir();
  vi.advanceTimersByTime(5 * MINUTE - 1);
  expect(calls).toEqual([true]);
  vi.advanceTimersByTime(1);
  expect(calls).toEqual([true, false]);
  vi.advanceTimersByTime(60 * MINUTE);
  expect(calls).toEqual([true, false]);
});

test('everything that happens starts the 5 minutes again, and asks for the screen only once', () => {
  const { calls, screen } = told();
  for (let times = 0; times < 10; times++) {
    screen.stir();
    vi.advanceTimersByTime(4 * MINUTE);
  }
  expect(calls).toEqual([true]);
  vi.advanceTimersByTime(MINUTE);
  expect(calls).toEqual([true, false]);
});

test('a touch after that keeps it on again', () => {
  const { calls, screen } = told();
  screen.stir();
  vi.advanceTimersByTime(6 * MINUTE);
  screen.stir();
  expect(calls).toEqual([true, false, true]);
});

test('leaving the game lets it go at once, and only once', () => {
  const { calls, screen } = told();
  screen.stop();
  screen.stir();
  screen.stop();
  screen.stop();
  vi.advanceTimersByTime(6 * MINUTE);
  expect(calls).toEqual([true, false]);
});

test('a browser gets its lock back, also when it came late', async () => {
  const release = vi.fn();
  let give: (lock: { release: () => void }) => void = () => {};
  const request = vi.fn(() => new Promise((resolve) => (give = resolve)));
  vi.stubGlobal('navigator', { wakeLock: { request } });
  const screen = screenOnThisDevice();
  screen.stir();
  expect(request).toHaveBeenCalledExactlyOnceWith('screen');
  screen.stop();
  expect(release).not.toHaveBeenCalled();
  give({ release });
  await vi.runAllTimersAsync();
  expect(release).toHaveBeenCalledOnce();
});

test('a browser that cannot, or refuses, does no harm', async () => {
  vi.stubGlobal('navigator', {});
  const without = screenOnThisDevice();
  without.stir();
  without.stop();
  vi.stubGlobal('navigator', {
    wakeLock: { request: () => Promise.reject(new Error('Low battery')) },
  });
  const refused = screenOnThisDevice();
  refused.stir();
  refused.stop();
  await vi.runAllTimersAsync();
});
