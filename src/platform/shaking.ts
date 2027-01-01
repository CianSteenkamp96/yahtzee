/**
 * Shaking the phone. Movement is looked at and forgotten: it is never saved, logged or sent. The browser
 * version also works in the Android app.
 */

type Axes = { readonly x: number | null; readonly y: number | null; readonly z: number | null };
type Vector = readonly [x: number, y: number, z: number];
type Reading = { readonly ms: number; readonly pull: Vector };
/** What we use of a `DeviceMotionEvent`, in m/s². */
export type Movement = {
  readonly timeStamp: number;
  readonly acceleration?: Axes | null;
  readonly accelerationIncludingGravity?: Axes | null;
};

/** A swing is at least this hard. Walking stays below it. */
const HARD = 14;
const SWINGS = 3;
const WITHIN_MS = 600;
/** Only after this much rest can there be another shake, so a long one counts once. Walking is rest too. */
const CALM = 10;
const REST_MS = 400;
/** How quickly we believe that the phone is held in another way. */
const GRAVITY_MS = 800;

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sizeOf = (pull: Vector) => Math.sqrt(dot(pull, pull));

function vectorOf(axes: Axes | null | undefined): Vector | null {
  const { x, y, z } = axes ?? {};
  return typeof x === 'number' && typeof y === 'number' && typeof z === 'number' ? [x, y, z] : null;
}

/** Turns movements into pulls without gravity. `null` for a device that has nothing to say. */
export function readingsOf(): (movement: Movement) => Reading | null {
  let gravity: { ms: number; pull: Vector } | null = null;
  return ({ timeStamp: ms, acceleration, accelerationIncludingGravity }) => {
    const pull = vectorOf(acceleration);
    if (pull) return { ms, pull };
    const all = vectorOf(accelerationIncludingGravity);
    if (!all) return null;
    const last = gravity ?? { ms, pull: all };
    const part = 1 - Math.exp((last.ms - ms) / GRAVITY_MS);
    const [x, y, z] = all.map((axis, index) => {
      const before = last.pull[index] ?? 0;
      return before + (axis - before) * part;
    }) as [number, number, number];
    gravity = { ms, pull: [x, y, z] };
    return { ms, pull: [all[0] - x, all[1] - y, all[2] - z] };
  };
}

/**
 * Says at which reading a shake is a shake: some hard swings in a short time, each against the one
 * before. It needs every reading, also when a shake would do nothing, to know when one is over.
 */
export function shakes(): (reading: Reading) => boolean {
  let swings: number[] = [];
  let last: Vector | null = null;
  let lastMoved = 0;
  let isResting = true;
  return ({ ms, pull }) => {
    const size = sizeOf(pull);
    if (size > CALM) {
      if (ms - lastMoved > REST_MS) {
        isResting = true;
        swings = [];
        last = null;
      }
      lastMoved = ms;
    }
    if (!isResting || size < HARD) return false;
    // At least 120 degrees from the last swing, because nobody shakes in one straight line.
    if (!last || dot(pull, last) < -0.5 * size * sizeOf(last)) {
      swings = [...swings.filter((each) => ms - each < WITHIN_MS), ms];
      last = pull;
    }
    if (swings.length < SWINGS) return false;
    isResting = false;
    return true;
  };
}

type Asking = { requestPermission?: () => Promise<PermissionState> };
const asking = () => (globalThis.DeviceMotionEvent ?? {}) as Asking;

/** Shows the question of the device, if it has one. Call it straight from a tap, without waiting first. */
export async function askToShake(): Promise<boolean> {
  try {
    return ((await asking().requestPermission?.()) ?? 'granted') === 'granted';
  } catch {
    return false;
  }
}

/** `yes`: movement arrives. `ask`: an iPhone, or a browser like it, first wants a yes. `no`: that was a no. */
export type CanShake = 'yes' | 'ask' | 'no';

/**
 * Finds out if this is a phone that can be shaken, and tells it each time it knows more. A laptop never
 * does. Chrome has the function of the iPhone too, so that alone does not say if there is a question.
 */
export function findShaking(tell: (can: CanShake) => void): () => void {
  if (!matchMedia('(pointer: coarse)').matches) return () => {};
  const readingOf = readingsOf();
  let isKnown = false;
  const stop = () => {
    isKnown = true;
    removeEventListener('devicemotion', look);
  };
  const look = (event: DeviceMotionEvent) => {
    if (!readingOf(event)) return;
    stop();
    tell('yes');
  };
  addEventListener('devicemotion', look);
  // Without a tap this shows nothing. An iPhone fails then, unless it knows the answer.
  const quietly = async () => asking().requestPermission?.() ?? 'granted';
  quietly()
    .catch(() => 'prompt')
    .then((answer) => {
      // With a yes, only a real reading shows that there is a sensor.
      if (!isKnown && answer !== 'granted') tell(answer === 'denied' ? 'no' : 'ask');
    });
  return stop;
}

/** Calls `then` once for every shake, until the function that it gives is called. */
export function onShake(then: () => void): () => void {
  const readingOf = readingsOf();
  const isShake = shakes();
  const feel = (event: DeviceMotionEvent) => {
    const reading = readingOf(event);
    if (reading && isShake(reading) && !document.hidden) then();
  };
  addEventListener('devicemotion', feel);
  return () => removeEventListener('devicemotion', feel);
}
