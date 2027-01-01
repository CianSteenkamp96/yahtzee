import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  type CanShake,
  findShaking,
  type Movement,
  onShake,
  readingsOf,
  shakes,
} from './shaking.ts';

/** Movement without gravity at a moment in seconds, in m/s². */
type Motion = (seconds: number) => [number, number, number];

/** The same in every run, and a little different in every reading, as in a real phone. */
const noise = (seconds: number) => 0.5 * Math.sin(seconds * 977) + 0.4 * Math.sin(seconds * 1531);
const nothing: Motion = (s) => [noise(s), noise(s + 1), noise(s + 2)];
const walking =
  (steps: number, strength: number): Motion =>
  (s) => {
    const step = 2 * Math.PI * steps * s;
    return [
      strength * 0.35 * Math.sin(step / 2) + noise(s),
      strength * (Math.sin(step) + 0.5 * Math.sin(2 * step + 1)),
      strength * 0.4 * Math.sin(step + 2) + noise(s + 1),
    ];
  };
/** Back and forth this often in a second, from a moment and for so long. */
const shaking =
  (often: number, strength: number, from = 1, seconds = 0.8): Motion =>
  (s) => {
    const on = s > from && s < from + seconds;
    const swing = on ? strength * Math.sin(2 * Math.PI * often * (s - from)) : 0;
    return [swing + noise(s), 0.3 * swing + noise(s + 1), 0.2 * swing + noise(s + 2)];
  };
/** Put down hard on a table, every two seconds. */
const knocking: Motion = (s) => {
  const since = s % 2;
  const knock = since < 0.15 ? 30 * Math.exp(-since * 30) * Math.cos(since * 2 * Math.PI * 18) : 0;
  return [noise(s), noise(s + 1), knock];
};
const both =
  (one: Motion, other: Motion): Motion =>
  (s) => {
    const [x, y, z] = one(s);
    const [a, b, c] = other(s);
    return [x + a, y + b, z + c];
  };

const SPEEDS = [20, 60, 100];
function count(motion: Motion, seconds: number, often: number, withGravity = false): number {
  const isShake = shakes();
  const readingOf = readingsOf();
  let found = 0;
  for (let index = 0; index < seconds * often; index++) {
    const s = index / often;
    const [x, y, z] = motion(s);
    const event: Movement = withGravity
      ? { timeStamp: s * 1000, accelerationIncludingGravity: { x, y: y + 6, z: z + 7.7 } }
      : { timeStamp: s * 1000, acceleration: { x, y, z } };
    const reading = readingOf(event);
    if (reading && isShake(reading)) found++;
  }
  return found;
}

describe.each(SPEEDS)('with %i readings in a second', (often) => {
  test.each([
    ['soft', shaking(3, 17, 1, 1)],
    ['normal', shaking(4, 20)],
    ['short and hard', shaking(5, 25, 1, 0.5)],
    ['very long', shaking(5, 30, 1, 6)],
    ['while walking', both(walking(2, 6), shaking(4, 22))],
  ])('one %s shake is one roll', (_, motion) => {
    expect(count(motion, 10, often)).toBe(1);
  });

  test.each([
    ['lying still', nothing],
    ['walking', walking(2, 8)],
    ['taking the stairs', walking(2.2, 11)],
    ['putting the phone down hard', knocking],
  ])('a minute of %s is none', (_, motion) => {
    expect(count(motion, 60, often)).toBe(0);
  });

  test('two shakes with a rest between them are two', () => {
    expect(count(both(shaking(4, 20, 1), shaking(4, 20, 3)), 10, often)).toBe(2);
  });

  test('two shakes while walking are two', () => {
    const twice = both(shaking(4, 22, 1), shaking(4, 22, 4));
    expect(count(both(walking(2, 6), twice), 10, often)).toBe(2);
  });

  test('a short stop in a shake does not make it two', () => {
    expect(count(both(shaking(4, 20, 1, 0.75), shaking(4, 20, 2, 0.75)), 10, often)).toBe(1);
  });
});

test('a phone that cannot take gravity away does as well', () => {
  expect(count(shaking(4, 20, 2), 10, 60, true)).toBe(1);
  expect(count(walking(2, 8), 60, 60, true)).toBe(0);
  expect(count(nothing, 60, 60, true)).toBe(0);
});

describe('a reading without numbers is none:', () => {
  const nobody = { x: null, y: null, z: null };
  test.each<Movement>([
    { timeStamp: 0 },
    { timeStamp: 0, acceleration: null, accelerationIncludingGravity: null },
    { timeStamp: 0, acceleration: nobody, accelerationIncludingGravity: nobody },
    { timeStamp: 0, acceleration: { x: null, y: 1, z: 1 } },
    { timeStamp: 0, acceleration: { x: 1, y: null, z: 1 } },
    { timeStamp: 0, acceleration: { x: 1, y: 1, z: null } },
  ])('%j', (event) => {
    expect(readingsOf()(event)).toBeNull();
  });
});

describe('on a device', () => {
  const device = { page: new EventTarget(), isPhone: true, hidden: false };
  beforeEach(() => {
    Object.assign(device, { page: new EventTarget(), isPhone: true, hidden: false });
    const { page } = device;
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
    vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
    vi.stubGlobal('matchMedia', () => ({ matches: device.isPhone }));
    vi.stubGlobal('document', {
      get hidden() {
        return device.hidden;
      },
    });
  });
  afterEach(() => void vi.unstubAllGlobals());

  const move = (ms: number, x: number | null) => {
    const event = new Event('devicemotion');
    Object.defineProperty(event, 'timeStamp', { value: ms });
    device.page.dispatchEvent(Object.assign(event, { acceleration: { x, y: 0, z: 0 } }));
  };
  const shakeAt = (ms: number) => {
    for (let swing = 0; swing < 6; swing++) move(ms + swing * 100, swing % 2 ? 22 : -22);
  };

  test('a shake is told until nobody listens any more', () => {
    const then = vi.fn();
    const stop = onShake(then);
    shakeAt(1000);
    shakeAt(3000);
    expect(then).toHaveBeenCalledTimes(2);
    stop();
    shakeAt(5000);
    expect(then).toHaveBeenCalledTimes(2);
  });

  test('a shake of a page that nobody sees is not told', () => {
    const then = vi.fn();
    onShake(then);
    device.hidden = true;
    shakeAt(1000);
    expect(then).not.toHaveBeenCalled();
  });

  /** What it tells before and after a real reading, when the browser answers this without a tap. */
  async function found(answer?: () => Promise<string>) {
    vi.stubGlobal('DeviceMotionEvent', answer && { requestPermission: answer });
    const told: CanShake[] = [];
    findShaking((can) => told.push(can));
    move(1000, null);
    for (let turn = 0; turn < 10; turn++) await null;
    const before = [...told];
    move(2000, 0.1);
    move(3000, 0.1);
    return { before, after: told.slice(before.length) };
  }

  test('without a question, a reading with numbers shows that it can be shaken', async () => {
    expect(await found()).toEqual({ before: [], after: ['yes'] });
    expect(await found(async () => 'granted')).toEqual({ before: [], after: ['yes'] });
  });

  test('an open question shows the switch, because nothing else tells if there is a sensor', async () => {
    const refuses = () => Promise.reject(new Error('This needs a tap'));
    expect((await found(refuses)).before).toEqual(['ask']);
    expect((await found(async () => 'prompt')).before).toEqual(['ask']);
    expect((await found(async () => 'denied')).before).toEqual(['no']);
  });

  test('a laptop is never one, whatever it answers', async () => {
    device.isPhone = false;
    expect(await found(async () => 'prompt')).toEqual({ before: [], after: [] });
  });
});
