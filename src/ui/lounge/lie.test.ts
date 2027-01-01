import { describe, expect, test } from 'vitest';
import { planMove } from '../dice/throw.ts';
import { seeded } from '../testing.ts';
import type { Lie } from './lie.ts';
import { lieOf, loungeGround, TRAY } from './lie.ts';
import { between, corners } from './testing.ts';

/** Every run has the same games, or a test could fail by chance. */
const random = seeded(7);
const idOf = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () =>
    Math.floor(random() * 16).toString(16),
  );
/** The keys of whole games, as `tableOf` makes them: id, filled rows, rolls left and saved rolls. */
const ROLLS = Array.from({ length: 300 }, (_, game) => {
  const id = idOf();
  const turns = Array.from({ length: 13 * (1 + (game % 6)) }, (_, turn) => turn);
  return turns.flatMap((turn) => [2, 1, 0].map((left) => `${id} ${turn} ${left} 0`));
}).flat();
const LAYOUTS = ROLLS.map(lieOf);

const pairs = (lies: readonly Lie[]) =>
  lies.flatMap((one, index) => lies.slice(index + 1).map((other) => [one, other] as const));
const smallest = (numbers: number[]) => numbers.reduce((a, b) => Math.min(a, b));
const share = (holds: (lies: readonly Lie[]) => boolean) =>
  LAYOUTS.filter(holds).length / LAYOUTS.length;

describe('where the dice lie in the tray', () => {
  test('no two dice touch each other, in many thousands of throws', () => {
    expect(LAYOUTS.length).toBeGreaterThan(40_000);
    expect(LAYOUTS.every((lies) => lies.length === 5)).toBe(true);
    expect(smallest(LAYOUTS.flatMap(pairs).map(([a, b]) => between(a, b)))).toBeGreaterThan(0.02);
    // Seconds on a computer that is busy.
  }, 30_000);

  test('no die touches the rim', () => {
    const toRim = LAYOUTS.flat()
      .flatMap(corners)
      .map(([x, y]) => TRAY - Math.hypot(x, y));
    expect(smallest(toRim)).toBeGreaterThan(0.09);
  });

  test('a finger can tap each of them', () => {
    const apart = LAYOUTS.flatMap(pairs).map(([a, b]) =>
      Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)),
    );
    expect(smallest(apart)).toBeGreaterThan(1);
  });

  test('they lie the same for the same roll, and elsewhere for the next', () => {
    expect(ROLLS.slice(0, 100).map(lieOf)).toEqual(LAYOUTS.slice(0, 100));
    // In this many, two rolls far apart may happen to lie the same.
    const different = new Set(LAYOUTS.map((lies) => JSON.stringify(lies))).size;
    expect(different).toBeGreaterThan(LAYOUTS.length - 5);
    const far = LAYOUTS.slice(1).filter((lies, index) => {
      const before = LAYOUTS[index] as readonly Lie[];
      const moved = lies.filter(
        ({ x, y }, die) => Math.hypot(x - (before[die]?.x ?? 0), y - (before[die]?.y ?? 0)) > 0.5,
      );
      return moved.length >= 3;
    });
    expect(far.length / LAYOUTS.length).toBeGreaterThan(0.95);
  });

  test('throws do not look alike: not always a ring, and not in the same order', () => {
    const near = ({ x, y }: Lie) => Math.hypot(x, y) < (TRAY - 0.8) / 2;
    expect(share((lies) => lies.some(near))).toBeGreaterThan(0.3);
    expect(share((lies) => !lies.some(near))).toBeGreaterThan(0.3);

    const orders = new Map<string, number>();
    for (const lies of LAYOUTS) {
      const round = [0, 1, 2, 3, 4].sort(
        (a, b) =>
          Math.atan2(lies[a]?.y ?? 0, lies[a]?.x ?? 0) -
          Math.atan2(lies[b]?.y ?? 0, lies[b]?.x ?? 0),
      );
      const order = [...round, ...round].slice(round.indexOf(0), round.indexOf(0) + 5).join('');
      orders.set(order, (orders.get(order) ?? 0) + 1);
    }
    expect(orders.size).toBe(24);
    expect(Math.max(...orders.values()) / LAYOUTS.length).toBeLessThan(0.1);
  });
});

test('dice that roll longer turn back before they touch the rim', () => {
  const { places, edge } = loungeGround({ roll: 'game 1' });
  const radius = 'radius' in edge ? edge.radius : 0;
  // To the corner of a die, with the little that it may go too far.
  expect(radius + Math.SQRT1_2).toBeLessThan(TRAY);
  expect(radius).toBeGreaterThan(1.5);
  const far = places.map(({ x, y }) => Math.hypot(x, y));
  expect(Math.max(...far)).toBeLessThanOrEqual(radius);
});

test('a die that hits the table is inside the rim, and not on another die', () => {
  for (const lies of LAYOUTS.slice(0, 5000)) {
    const side = random() < 0.5 ? -1 : 1;
    const hits = lies.map((lie) =>
      planMove(random, side)
        .poses.filter(({ height }) => height === 0)
        .map(({ x, y }) => ({ x: lie.x + x, y: lie.y + y })),
    );
    const toRim = hits.flat().map(({ x, y }) => TRAY - Math.hypot(x, y));
    expect(smallest(toRim)).toBeGreaterThan(0.5);
    const apart = hits.flatMap((one, die) =>
      hits
        .slice(die + 1)
        .flat()
        .flatMap((b) => one.map((a) => Math.hypot(a.x - b.x, a.y - b.y))),
    );
    expect(smallest(apart)).toBeGreaterThan(1.1);
  }
});
