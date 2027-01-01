/** Vibration. The browser version also works in the Android app, which needs the permission `VIBRATE`. */

/** When something lands, in milliseconds from now, and how hard from 0 to 1. */
type Landing = { readonly at: number; readonly force: number };

/** You would not feel a softer one. */
const SOFTEST = 0.25;
/** A motor cannot do less than `SHORTEST`, and cannot stop and start again within `GAP`. */
const SHORTEST = 8;
const LONGEST = 20;
const GAP = 25;

/** A laptop can have the function without a motor, so a finger must be the main way to point. */
export const canVibrate = () =>
  typeof navigator.vibrate === 'function' && matchMedia('(pointer: coarse)').matches;

/** How long to vibrate, wait, vibrate and so on. It begins with 0 when the first landing is later. */
export function pulsesOf(landings: readonly Landing[]): number[] {
  const pulses: { from: number; to: number }[] = [];
  const felt = landings.filter(({ force }) => force >= SOFTEST).sort((a, b) => a.at - b.at);
  for (const { at, force } of felt) {
    const to = at + SHORTEST + (LONGEST - SHORTEST) * force;
    const last = pulses.at(-1);
    if (last && at - last.to < GAP) last.to = Math.max(last.to, to);
    else pulses.push({ from: at, to });
  }
  const numbers = pulses.flatMap(({ from, to }, index) => [
    Math.round(from - (pulses[index - 1]?.to ?? 0)),
    Math.round(to - from),
  ]);
  // The first number is a wait, and the browser wants to begin with vibrating.
  return numbers[0] === 0 ? numbers.slice(1) : numbers.length > 0 ? [0, ...numbers] : [];
}

/** In silent mode a phone does not vibrate. Takes the place of what was still to come. */
export function vibrate(landings: readonly Landing[]): void {
  if (canVibrate() && !document.hidden) navigator.vibrate(pulsesOf(landings));
}

export function stopVibrating(): void {
  if (canVibrate()) navigator.vibrate(0);
}
