import type { Die } from '../../game/index.ts';

/** How long a short throw takes, until all dice lie still. The session keeps a game waiting just as long. */
export const THROW_MS = 900;
/** In a short throw, the middle of a die stays within this distance of its resting place, in die sizes. */
export const REACH = 2.5;

/** Where a die is at one moment of a throw. Distances are in die sizes, from its resting place. */
export type Pose = {
  /** From 0, the start, to 1, the end. */
  readonly at: number;
  readonly x: number;
  readonly y: number;
  /** Above the table. */
  readonly height: number;
  /**
   * How it still has to turn: in degrees around the z, x and y axis, or as a rotation matrix of three
   * rows when it rolls in any direction.
   */
  readonly turn: readonly [number, number, number] | Rotation;
  /** How it goes on from here to the next pose. */
  readonly easing: string;
};

/** Three rows of three. */
export type Rotation = readonly [
  ...[number, number, number],
  ...[number, number, number],
  ...[number, number, number],
];

/** The path of one thrown die. It holds no number: a path cannot know or decide the result. */
export type Move = {
  readonly ms: number;
  readonly poses: readonly Pose[];
  /** When this die is heard and felt. */
  readonly hits: readonly Hit[];
};

/** A die that touches the table. All that sound and vibration know of a throw, so they cannot tell a number. */
export type Hit = {
  /** Milliseconds after the start of the throw. */
  readonly at: number;
  /** From 0 to 1. */
  readonly force: number;
};

/** How far each face is turned away from the one in front, in degrees around the x and y axis. */
export const FACES: Readonly<Record<Die, readonly [number, number]>> = {
  1: [0, 0],
  2: [90, 0],
  3: [0, -90],
  4: [0, 90],
  5: [-90, 0],
  6: [0, 180],
};

const FALL = 'cubic-bezier(.5, 0, .9, .6)';
const RISE = 'cubic-bezier(.2, .6, .5, 1)';

const HIGHEST = 1.7;

/**
 * Makes up a path: a die falls, bounces, rolls over onto a face and comes to rest. It rolls in the
 * direction in which it travels, like a real one. `random` only makes throws look different. `side` is
 * where it comes from, and is the same for all dice of a throw. It hits the table close to its
 * resting place, so that dice do not land on each other.
 */
export function planMove(random: () => number, side: 1 | -1): Move {
  const between = (low: number, high: number) => low + (high - low) * random();
  const x = side * between(0.7, 1.3);
  const y = -between(0.2, 0.5);
  const spin = side * between(-35, 70);
  // The last roll is over one edge: to the side or towards you.
  const [lastX, lastY] = random() < 0.6 ? [0, side * 90] : [90, 0];
  const turnX = lastX + between(40, 120);
  const turnY = lastY + side * between(40, 120);
  const firstHit = between(0.38, 0.44);
  const secondHit = between(0.76, 0.82);
  const bounce = between(0.35, 0.6);
  const ms = between(680, THROW_MS - 100);
  const poses: Pose[] = [
    {
      at: 0,
      x,
      y,
      height: between(1.45, HIGHEST),
      turn: [spin * 2, turnX + between(200, 380), turnY + side * between(200, 380)],
      easing: FALL,
    },
    {
      at: firstHit,
      x: x * 0.15,
      y: y * 0.15,
      height: 0,
      turn: [spin, turnX, turnY],
      easing: RISE,
    },
    {
      at: (firstHit + secondHit) / 2,
      x: x * 0.07,
      y: y * 0.07,
      height: bounce,
      turn: [spin * 0.45, lastX * 0.75, lastY * 0.75],
      easing: FALL,
    },
    { at: secondHit, x: 0, y: 0, height: 0, turn: [spin * 0.12, 0, 0], easing: RISE },
    { at: 0.92, x: 0, y: 0, height: 0.05, turn: [spin * 0.03, 0, 0], easing: FALL },
    { at: 1, x: 0, y: 0, height: 0, turn: [0, 0, 0], easing: 'linear' },
  ];
  return { ms, poses, hits: landings(ms, poses) };
}

/** What falls from higher hits harder. */
const landings = (ms: number, poses: readonly Pose[]): Hit[] =>
  poses.flatMap(({ at, height }, index) => {
    const from = poses[index - 1]?.height ?? 0;
    return height === 0 && from > 0 ? [{ at: at * ms, force: Math.sqrt(from / HIGHEST) }] : [];
  });

/** All dice that are put down lie there within this time. */
export const PUT_DOWN_MS = 100;
/** For someone who asks for less motion: dice that are put down, one just after the other. */
export const putDown = (random: () => number, dice: number): Hit[] =>
  Array.from({ length: dice }, (_, die) => ({
    at: (PUT_DOWN_MS / 5) * (die + random() * 0.8),
    force: 0.4 + 0.15 * random(),
  }));

/** Where the middle of the die is drawn. You look down on the table, a little from the front. */
export const middle = ({ x, y, height }: Pose): [number, number] => [x, y - height * 0.95];
