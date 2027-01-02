import { describe, expect, test } from 'vitest';
import { pulsesOf } from '../../platform/vibration.ts';
import { lieOf, loungeGround } from '../lounge/lie.ts';
import { seeded } from '../testing.ts';
import { type Ground, planLongThrow } from './roll.ts';
import type { Move, Pose } from './throw.ts';
import { IN_A_ROW, pulseGap, ROLL_MS } from './use-throw.ts';

const HELD = { none: [], some: [1, 3] };
/** As Studio has it when there is room: three above two. */
const TWO_ROWS: Ground = {
  places: [
    [-1.25, -0.66],
    [0, -0.66],
    [1.25, -0.66],
    [-0.62, 0.66],
    [0.62, 0.66],
  ].map(([x = 0, y = 0]) => ({ x, y, angle: 0 })),
  keepsHeld: true,
  edge: { left: -1.9, right: 1.9, top: -1.1, bottom: 1.1 },
};
const thrownWith = (held: readonly number[]) => [0, 1, 2, 3, 4].map((die) => !held.includes(die));
const GROUNDS = {
  'the tray': (roll: number) => loungeGround({ roll: `game ${roll}` }),
  'one row': () => IN_A_ROW,
  'two rows': () => TWO_ROWS,
};
const LENGTHS = { longer: ROLL_MS.longer, long: ROLL_MS.long };

type Throw = { ground: Ground; thrown: readonly boolean[]; moves: (Move | null)[] };
const throwsOn = (name: keyof typeof GROUNDS, held: keyof typeof HELD, ms: number): Throw[] =>
  Array.from({ length: 60 }, (_, roll) => {
    const thrown = thrownWith(HELD[held]);
    const ground = GROUNDS[name](roll);
    return { ground, thrown, moves: planLongThrow(ground, thrown, ms, seeded(roll * 7919)) };
  });

/** Where a die is at a moment, as the browser draws it between two poses. */
function poseAt({ ms, poses }: Move, time: number): Pick<Pose, 'x' | 'y' | 'height'> {
  const at = Math.min(1, time / ms);
  const next = Math.max(
    1,
    poses.findIndex((pose) => pose.at >= at),
  );
  const [a, b] = [poses[next - 1] as Pose, poses[next] as Pose];
  const part = (at - a.at) / (b.at - a.at);
  const mixed = (from: number, to: number) => from + (to - from) * part;
  return { x: mixed(a.x, b.x), y: mixed(a.y, b.y), height: mixed(a.height, b.height) };
}
const firstHit = ({ hits }: Move) => hits[0]?.at ?? 0;

describe.each(Object.entries(LENGTHS))('a throw that rolls %s', (_, ms) => {
  describe.each(Object.keys(GROUNDS) as (keyof typeof GROUNDS)[])('on %s', (name) => {
    describe.each(Object.keys(HELD) as (keyof typeof HELD)[])('with %s held', (held) => {
      const all = throwsOn(name, held, ms);
      const moves = all.flatMap(({ moves }) => moves.filter((move) => move !== null));

      test('moves only the dice that are not held, and ends flat where they lie', () => {
        for (const { thrown, moves } of all) {
          expect(moves.map((move) => move !== null)).toEqual(thrown);
        }
        for (const { poses } of moves) {
          const last = { at: 1, x: 0, y: 0, height: 0, turn: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
          expect(poses.at(-1)).toMatchObject(last);
          expect(poses[0]?.at).toBe(0);
          expect(poses[0]?.height).toBeGreaterThan(1.5);
        }
      });

      test('really rolls: it goes on over the table for most of the time, and turns over and over', () => {
        for (const { ms: time, poses, hits } of moves) {
          expect(time).toBeGreaterThan(ms * 0.85);
          expect(time).toBeLessThan(ms - 90);
          const onTable = poses.filter(({ at }) => at * time > (hits[0]?.at ?? 0));
          const way = onTable
            .slice(1)
            .reduce(
              (sum, pose, index) =>
                sum +
                Math.hypot(pose.x - (onTable[index]?.x ?? 0), pose.y - (onTable[index]?.y ?? 0)),
              0,
            );
          expect(way).toBeGreaterThan(ms / 600);
          expect(hits.length).toBeGreaterThan(5);
        }
      });

      test('no die rolls over another, over a held one or over the edge', () => {
        let tight = 0;
        for (const { ground, moves } of all) {
          const { places, keepsHeld, edge } = ground;
          const lying = places.flatMap((a, index) =>
            places.slice(index + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y)),
          );
          const wanted = Math.min(1.35, ...lying) - 0.1;
          let closest = Number.POSITIVE_INFINITY;
          for (let time = 0; time <= ms; time += 20) {
            const down = places.map((place, index) => {
              const move = moves[index];
              if (move ? time < firstHit(move) : !keepsHeld) return null;
              const { x, y } = move ? poseAt(move, time) : { x: 0, y: 0 };
              return { x: place.x + x, y: place.y + y };
            });
            for (const [index, die] of down.entries()) {
              if (!die) continue;
              for (const other of down.slice(index + 1)) {
                if (other)
                  closest = Math.min(closest, Math.hypot(die.x - other.x, die.y - other.y));
              }
              if ('radius' in edge) {
                expect(Math.hypot(die.x, die.y)).toBeLessThan(edge.radius + 0.2);
              } else {
                expect(die.x).toBeGreaterThan(edge.left - 0.2);
                expect(die.x).toBeLessThan(edge.right + 0.2);
                expect(die.y).toBeGreaterThan(edge.top - 0.2);
                expect(die.y).toBeLessThan(edge.bottom + 0.2);
              }
            }
          }
          // Less than 1 would be one in the other. Corners may touch for a moment, but seldom.
          expect(closest).toBeGreaterThan(1.03);
          if (closest < wanted) tight++;
        }
        expect(tight).toBeLessThanOrEqual(all.length / 7);
      });

      test('is heard when it is seen: each landing is a hit, the first ones the hardest', () => {
        for (const move of moves) {
          const { ms: time, poses, hits } = move;
          expect(hits.map(({ at }) => at)).toEqual(hits.map(({ at }) => at).sort((a, b) => a - b));
          for (const { force } of hits) {
            expect(force).toBeGreaterThan(0);
            expect(force).toBeLessThanOrEqual(1);
          }
          expect(Math.max(...hits.map(({ force }) => force))).toBe(hits[0]?.force);
          // Whenever a die comes down on the table, there is a hit at that moment.
          for (const [index, { at, height }] of poses.entries()) {
            const before = poses[index - 1]?.height ?? 0;
            const next = poses[index + 1]?.height ?? 1;
            const high = Math.max(
              ...poses.slice(Math.max(0, index - 8), index).map((p) => p.height),
            );
            if (height <= before && height < next && height < 0.08 && high - height > 0.1) {
              const nearest = Math.min(...hits.map((hit) => Math.abs(hit.at - at * time)));
              expect(nearest).toBeLessThan(90);
            }
          }
          for (const { at, force } of hits) {
            // The hard ones are landings. Until the next one the die is on its edge at most.
            if (force > 0.5) expect(poseAt(move, at).height).toBeLessThan(0.5);
          }
          expect(hits.at(-1)?.at).toBeCloseTo(time);
        }
      });

      test('comes from one side', () => {
        for (const { moves } of all) {
          const sides = moves.flatMap((move) => {
            const [first, second] = move?.poses ?? [];
            return first && second ? [Math.sign(second.x - first.x)] : [];
          });
          expect(new Set(sides).size).toBe(1);
        }
      });
    });
  });

  test('can be felt: pulses that stand apart, all of them before the end and below the limit', () => {
    for (const { moves } of throwsOn('the tray', 'none', ms)) {
      const hits = moves.flatMap((move) => move?.hits ?? []);
      const pulses = pulsesOf(hits, pulseGap(ms));
      // Chromium drops all after 99: kVibrationPatternLengthMax in its vibration_controller.cc.
      expect(pulses.length).toBeLessThan(99);
      expect(pulses.length).toBeGreaterThan(10);
      expect(pulses.reduce((sum, each) => sum + each, 0)).toBeLessThanOrEqual(ms);
      const buzzing = pulses
        .filter((_, index) => index % 2 === 0)
        .reduce((sum, each) => sum + each, 0);
      expect(buzzing).toBeLessThan(ms / 6);
    }
  });
});

test.each(Object.values(LENGTHS))('in %i ms a die between held ones does not rattle', (ms) => {
  const moves = throwsOn('one row', 'some', ms).flatMap(({ moves }) => moves.filter(Boolean));
  const hits = moves.reduce((sum, move) => sum + (move?.hits.length ?? 0), 0);
  // It bumps into them again and again, and that sounds as one.
  expect(hits / moves.length).toBeLessThan(ms / 100);
});

/** As on a phone of 360 x 640, where Studio has one row and hardly any room around it. */
const LOW_PHONE: Ground = {
  places: [-2, -1, 0, 1, 2].map((place) => ({ x: place * 1.214, y: 0, angle: 0 })),
  keepsHeld: true,
  edge: { left: -2.51, right: 2.51, top: -0.6, bottom: 1.1 },
};
/** How often a die turns back on the table, in a second. */
function turnsBack({ ms, poses, hits }: Move): number {
  const down = poses.filter(({ at }) => at * ms > (hits[0]?.at ?? 0));
  const steps = down.slice(1).map(({ x, y }, index) => {
    const before = down[index] as Pose;
    return { x: x - before.x, y: y - before.y };
  });
  const back = steps.filter(({ x, y }, index) => {
    const before = steps[index - 1];
    return before && x * before.x + y * before.y < -1e-6;
  });
  return back.length / ((ms - (hits[0]?.at ?? 0)) / 1000);
}

describe.each(Object.entries(LENGTHS))('in one row, a throw that rolls %s', (_, ms) => {
  test.each([
    ['in the settings', IN_A_ROW],
    ['on a low phone', LOW_PHONE],
  ])('does not shake in place between two others: %s', (_, ground) => {
    // Every choice of held dice, except all five.
    for (let choice = 0; choice < 31; choice++) {
      const thrown = [0, 1, 2, 3, 4].map((die) => !((choice >> die) & 1));
      for (let seed = 1; seed <= 20; seed++) {
        for (const move of planLongThrow(ground, thrown, ms, seeded(seed * 7919 + choice))) {
          if (move) expect(turnsBack(move)).toBeLessThan(15);
        }
      }
    }
  });

  test('still has dice that roll along the row, next to those that leave it', () => {
    let without = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const moves = planLongThrow(IN_A_ROW, thrownWith([]), ms, seeded(seed * 7919));
      const isAlong = moves.some((move) => {
        // The last pose in which it is not in its place yet.
        const last = move?.poses.findLast(({ x, y }) => Math.hypot(x, y) > 1e-6);
        return last && Math.abs(last.x) > Math.abs(last.y);
      });
      if (!isAlong) without++;
    }
    expect(without).toBeLessThan(30);
  });

  test('is felt for as long as the dice roll', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const moves = planLongThrow(IN_A_ROW, thrownWith([]), ms, seeded(seed * 7919));
      const pulses = pulsesOf(
        moves.flatMap((move) => move?.hits ?? []),
        pulseGap(ms),
      );
      // The first one is the fall.
      const waits = pulses.filter((_, index) => index % 2 === 1).slice(1);
      expect(Math.max(...waits)).toBeLessThan(500);
    }
  });
});

test('throws come from both sides, and no two are the same', () => {
  const all = throwsOn('the tray', 'none', ROLL_MS.longer);
  const sides = all.map(({ moves }) => {
    const [first, second] = moves[0]?.poses ?? [];
    return Math.sign((second?.x ?? 0) - (first?.x ?? 0));
  });
  expect(new Set(sides)).toEqual(new Set([-1, 1]));
  expect(new Set(all.map(({ moves }) => JSON.stringify(moves))).size).toBe(all.length);
});

test('the tray of a roll is where the dice of that roll lie', () => {
  expect(loungeGround({ roll: 'game 7' }).places).toEqual(lieOf('game 7'));
});

test('dice roll right over the places of held dice in the tray, because those are on the rail', () => {
  const near = throwsOn('the tray', 'some', ROLL_MS.long).flatMap(({ ground, moves }) =>
    HELD.some.flatMap((held) => {
      const empty = ground.places[held];
      return moves.flatMap((move, index) => {
        const place = ground.places[index];
        if (!move || !empty || !place) return [];
        return move.poses
          .filter(({ at }) => at * move.ms > firstHit(move))
          .map(({ x, y }) => Math.hypot(place.x + x - empty.x, place.y + y - empty.y));
      });
    }),
  );
  expect(Math.min(...near)).toBeLessThan(0.3);
});
