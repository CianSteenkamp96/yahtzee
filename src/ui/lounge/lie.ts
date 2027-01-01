import type { Ground } from '../dice/index.ts';

/** How a die lies. Distances are in die sizes, from the middle of the tray. The angle is in degrees. */
export type Lie = { readonly x: number; readonly y: number; readonly angle: number };

/** From the middle of the tray to its rim. The style sheet works out the size of the dice from it. */
export const TRAY = 2.6;
/** From the middle of a die to its corner. */
const CORNER = Math.SQRT1_2;
/** As far from the middle as a die may lie. Then its corners stay off the rim at any angle. */
const ROOM = TRAY - CORNER - 0.1;
/** The middles of two dice are at least this far apart. Then they cannot touch at any angle. */
const APART = 2 * CORNER + 0.036;
/** With this many, where the dice began no longer shows. */
const JUMPS = 200;

/** The ground of this roll. Held dice are on the rail, so they are not in the way. */
export const loungeGround = ({ roll }: { roll: string }): Ground => ({
  places: lieOf(roll),
  keepsHeld: false,
  edge: { radius: ROOM },
});

/** Random numbers that are always the same for the same text. Only for how things look. */
function randomFrom(text: string): () => number {
  let state = 0;
  for (const letter of text) state = Math.imul(state ^ letter.charCodeAt(0), 0x01000193) + 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * Where the five dice of a roll lie. `roll` is the one of `Table`. It says nothing about the dice, so
 * neither does this. They begin in a ring and jump around, but never to a place that is not free.
 */
export function lieOf(roll: string): readonly Lie[] {
  const random = randomFrom(roll);
  const at = (distance: number, turn: number) => ({
    x: distance * Math.cos(turn * 2 * Math.PI),
    y: distance * Math.sin(turn * 2 * Math.PI),
  });
  const start = random();
  const places = Array.from({ length: 5 }, (_, die) => at(ROOM, start + die / 5));
  for (let jump = 0; jump < JUMPS; jump++) {
    const die = jump % places.length;
    const to = at(ROOM * Math.sqrt(random()), random());
    const isFree = places.every(
      ({ x, y }, other) => other === die || Math.hypot(x - to.x, y - to.y) >= APART,
    );
    if (isFree) places[die] = to;
  }
  // Jumping past the others is hard, so which die lies where is drawn apart.
  return places
    .map((place) => ({ ...place, angle: 100 * random() - 50, order: random() }))
    .sort((one, other) => one.order - other.order)
    .map(({ x, y, angle }) => ({ x, y, angle }));
}
