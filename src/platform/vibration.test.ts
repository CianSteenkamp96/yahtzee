import { expect, test, vi } from 'vitest';
import { pulsesOf, vibrate } from './vibration.ts';

const sum = (numbers: readonly number[]) => numbers.reduce((total, each) => total + each, 0);
/** Vibrating and waiting take turns, and it begins with vibrating. */
const vibrating = (pulses: readonly number[]) => sum(pulses.filter((_, index) => index % 2 === 0));

test('a hit that is not at the start waits first', () => {
  const [now, wait, pulse, ...more] = pulsesOf([{ at: 300, force: 1 }]);
  expect([now, wait]).toEqual([0, 300]);
  expect(pulse).toBeGreaterThanOrEqual(8);
  expect(pulse).toBeLessThanOrEqual(20);
  expect(more).toEqual([]);
});

test('a hit at the start does not wait', () => {
  expect(pulsesOf([{ at: 0, force: 1 }])).toHaveLength(1);
});

test('a harder hit is longer, and one that you would not feel is left out', () => {
  const at = (force: number) => vibrating(pulsesOf([{ at: 100, force }]));
  expect(at(1)).toBeGreaterThan(at(0.5));
  expect(at(0.15)).toBe(0);
  expect(pulsesOf([])).toEqual([]);
});

test('hits close together become one longer pulse, in any order', () => {
  const pulses = pulsesOf([
    { at: 320, force: 1 },
    { at: 300, force: 1 },
    { at: 310, force: 1 },
  ]);
  expect(pulses).toHaveLength(3);
  expect(pulses[2]).toBe(40);
  // A motor cannot stop and start again in 15 ms.
  const near = pulsesOf([
    { at: 300, force: 1 },
    { at: 335, force: 1 },
  ]);
  expect(near).toEqual([0, 300, 55]);
});

test('more dice vibrate longer, and all of it ends with the last hit', () => {
  const dice = (count: number) =>
    Array.from({ length: count }, (_, die) => [
      { at: 260 + die * 23, force: 0.97 },
      { at: 560 + die * 17, force: 0.5 },
      { at: 740 + die * 15, force: 0.17 },
    ]).flat();
  expect(vibrating(pulsesOf(dice(5)))).toBeGreaterThan(vibrating(pulsesOf(dice(3))));
  expect(vibrating(pulsesOf(dice(3)))).toBeGreaterThan(vibrating(pulsesOf(dice(1))));
  expect(sum(pulsesOf(dice(5)))).toBeLessThan(820);
});

test('a page that nobody sees does not vibrate', () => {
  const motor = vi.fn();
  const page = { hidden: false };
  vi.stubGlobal('navigator', { vibrate: motor });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('document', page);
  vibrate([{ at: 0, force: 1 }]);
  expect(motor).toHaveBeenCalledWith([20]);
  page.hidden = true;
  vibrate([{ at: 0, force: 1 }]);
  expect(motor).toHaveBeenCalledTimes(1);
  vi.unstubAllGlobals();
});

test('with a gap, every pulse can be felt by itself, and of two close hits the harder one is', () => {
  const close = [
    { at: 300, force: 0.4 },
    { at: 340, force: 0.9 },
    { at: 390, force: 0.5 },
    { at: 420, force: 0.3 },
  ];
  const [, wait, pulse, pause, last, ...more] = pulsesOf(close, 65);
  expect(wait).toBe(340);
  expect(pulse).toBe(19);
  expect(340 + (pulse ?? 0) + (pause ?? 0)).toBe(420);
  expect(last).toBeGreaterThanOrEqual(8);
  expect(more).toEqual([]);
  expect(pulsesOf(close, 0)).toEqual(pulsesOf(close));
});
