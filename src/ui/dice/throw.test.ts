import { describe, expect, test } from 'vitest';
import type { Die } from '../../game/index.ts';
import { FACES, hitsOf, middle, planMove, putDown, REACH, THROW_MS } from './throw.ts';

/** Random numbers that are the same in every run. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
const moves = Array.from({ length: 5000 }, (_, seed) =>
  planMove(seeded(seed * 7919), seed % 2 ? 1 : -1),
);
const ALWAYS_LOWEST = planMove(() => 0, -1);
const ALWAYS_HIGHEST = planMove(() => 1 - Number.EPSILON, 1);
const all = [...moves, ALWAYS_LOWEST, ALWAYS_HIGHEST];

describe('a throw', () => {
  test('ends at the resting place, flat on the table and without any turn left', () => {
    for (const { poses } of all) {
      expect(poses.at(-1)).toMatchObject({ at: 1, x: 0, y: 0, height: 0, turn: [0, 0, 0] });
    }
  });

  test('starts in the air, away from the resting place', () => {
    for (const { poses } of all) {
      expect(poses[0]?.at).toBe(0);
      expect(poses[0]?.height).toBeGreaterThan(1);
    }
  });

  test('never goes further from the resting place than REACH', () => {
    const distances = all.flatMap(({ poses }) => poses.map((pose) => Math.hypot(...middle(pose))));
    expect(Math.max(...distances)).toBeLessThanOrEqual(REACH);
    expect(Math.max(...distances)).toBeGreaterThan(REACH - 0.3);
  });

  test('hits the table close to the resting place, and comes from the given side', () => {
    for (const { poses } of all) {
      for (const { height, x, y } of poses)
        if (height === 0) expect(Math.hypot(x, y)).toBeLessThan(0.25);
    }
    expect(planMove(Math.random, 1).poses[0]?.x).toBeGreaterThan(0);
    expect(planMove(Math.random, -1).poses[0]?.x).toBeLessThan(0);
  });

  test('is over within THROW_MS, with time to spare for a slow first frame', () => {
    expect(THROW_MS).toBeLessThanOrEqual(900);
    for (const { ms } of all) expect(ms).toBeLessThanOrEqual(THROW_MS - 100);
  });

  test('goes forward in time', () => {
    for (const { poses } of all) {
      const times = poses.map((pose) => pose.at);
      expect(times).toEqual([...new Set(times)].sort((a, b) => a - b));
    }
  });

  test('looks different each time', () => {
    expect(new Set(moves.map((move) => JSON.stringify(move))).size).toBe(moves.length);
  });
});

describe('the hits of a throw', () => {
  test('are the moments at which the die touches the table, each softer than the one before', () => {
    for (const move of all) {
      const hits = hitsOf(move);
      const touches = move.poses.filter(({ height }) => height === 0);
      expect(hits.map(({ at }) => at)).toEqual(touches.map(({ at }) => at * move.ms));
      const forces = hits.map(({ force }) => force);
      expect(forces).toEqual([...forces].sort((a, b) => b - a));
      for (const force of forces) {
        expect(force).toBeGreaterThan(0);
        expect(force).toBeLessThanOrEqual(1);
      }
    }
  });

  test('come at once and softly when a die is only put down', () => {
    for (const count of [0, 1, 5]) {
      const hits = putDown(Math.random, count);
      expect(hits).toHaveLength(count);
      for (const { at, force } of hits) {
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at).toBeLessThanOrEqual(100);
        expect(force).toBeLessThan(0.6);
      }
    }
  });
});

test('opposite faces of a die add up to 7', () => {
  const facing = (die: Die) => {
    const [x, y] = FACES[die].map((degrees) => (degrees * Math.PI) / 180) as [number, number];
    return [Math.cos(x) * Math.sin(y), -Math.sin(x), Math.cos(x) * Math.cos(y)];
  };
  for (const die of [1, 2, 3] as const) {
    const opposite = facing((7 - die) as Die);
    facing(die).forEach((part, axis) => {
      expect(part + (opposite[axis] as number)).toBeCloseTo(0);
    });
  }
});
