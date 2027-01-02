import { describe, expect, test } from 'vitest';
import { pulsesOf } from '../../platform/vibration.ts';
import { lieOf, loungeGround } from '../lounge/lie.ts';
import { STUDIO_GROUNDS } from '../studio/testing.ts';
import { seeded } from '../testing.ts';
import { type Ground, planLongThrow } from './roll.ts';
import type { Move, Pose } from './throw.ts';
import { IN_A_ROW, pulseGap, ROLL_MS } from './use-throw.ts';

const HELD = { none: [], some: [1, 3] };
const thrownWith = (held: readonly number[]) => [0, 1, 2, 3, 4].map((die) => !held.includes(die));
const GROUNDS = {
  'the tray': (roll: number) => loungeGround({ roll: `game ${roll}` }),
  'one row': () => IN_A_ROW,
  'two rows': () => STUDIO_GROUNDS['412 x 915'],
};
const LENGTHS = { longer: ROLL_MS.longer, long: ROLL_MS.long };

type Throw = { ground: Ground; thrown: readonly boolean[]; moves: (Move | null)[] };
const throwsOn = (
  name: keyof typeof GROUNDS,
  held: keyof typeof HELD,
  ms: number,
  count = 60,
): Throw[] =>
  Array.from({ length: count }, (_, roll) => {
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
/** How far a die turns between two poses at most, as an angle. */
function mostTurned({ poses }: Move): number {
  const angles = poses.slice(1).map(({ turn }, index) => {
    const before = poses[index]?.turn as readonly number[];
    const same = turn.reduce((sum, part, cell) => sum + part * (before[cell] as number), 0);
    return Math.acos(Math.min(1, (same - 1) / 2));
  });
  return Math.max(...angles);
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

      test('no die rolls over another, over a held one or over the edge', {
        timeout: 30_000,
      }, () => {
        let tight = 0;
        const many = throwsOn(name, held, ms, 200);
        for (const { ground, moves } of many) {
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
          // Less than 1 would be one in the other. How far corners come over each other is in decision 0008.
          expect(closest).toBeGreaterThan(1.03);
          if (closest < wanted) tight++;
        }
        // Over many throws the most is 0.12, in two rows with none held. Twice as often would be too much.
        expect(tight / many.length).toBeLessThan(0.18);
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

      test('each die turns without a jerk, until it lies still', () => {
        for (const move of moves) expect(mostTurned(move)).toBeLessThan(0.4);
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

/** How often a die turns back on the table in half a second, at its worst. */
function turnsBack({ ms, poses, hits }: Move): number {
  const down = poses.filter(({ at }) => at * ms > (hits[0]?.at ?? 0));
  const steps = down.slice(1).map(({ x, y }, index) => {
    const before = down[index] as Pose;
    return { x: x - before.x, y: y - before.y };
  });
  const back = steps.flatMap(({ x, y }, index) => {
    const before = steps[index - 1];
    return before && x * before.x + y * before.y < -1e-6 ? [(down[index]?.at ?? 0) * ms] : [];
  });
  return Math.max(
    0,
    ...back.map((from) => back.filter((at) => at >= from && at < from + 490).length),
  );
}

/** A die that is tossed stays above its place once it came down. */
const isTossed = (move: Move) =>
  move.poses.every(({ at, x, y }) => at * move.ms < firstHit(move) || Math.hypot(x, y) < 1e-6);
const PLACES: Record<string, (roll: number) => Ground> = {
  ...Object.fromEntries(
    Object.entries(STUDIO_GROUNDS).map(([size, ground]) => [`Studio, ${size}`, () => ground]),
  ),
  'the settings': GROUNDS['one row'],
  Lounge: GROUNDS['the tray'],
};

describe.each(Object.entries(LENGTHS))('with room or without, a throw that rolls %s', (_, ms) => {
  test.each(Object.entries(PLACES))('does not shake in place: %s', (_, groundOf) => {
    // Every choice of held dice, except all five.
    for (let choice = 0; choice < 31; choice++) {
      const thrown = [0, 1, 2, 3, 4].map((die) => !((choice >> die) & 1));
      for (let seed = 1; seed <= 20; seed++) {
        for (const move of planLongThrow(groundOf(seed), thrown, ms, seeded(seed * 7919 + choice)))
          if (move) expect(turnsBack(move)).toBeLessThan(8);
      }
    }
  });

  test.each(Object.entries(PLACES))('tosses no die when none is held: %s', (_, groundOf) => {
    for (let seed = 1; seed <= 200; seed++) {
      const moves = planLongThrow(groundOf(seed), thrownWith([]), ms, seeded(seed * 7919));
      expect(moves.filter((move) => move && isTossed(move))).toEqual([]);
    }
  });

  test.each(Object.entries(PLACES))(
    'no moment tells how a die ends: %s',
    { timeout: 30_000 },
    (name, groundOf) => {
      // In the settings no die is ever held.
      for (let choice = 0; choice < (name === 'the settings' ? 1 : 31); choice++) {
        const thrown = [0, 1, 2, 3, 4].map((die) => !((choice >> die) & 1));
        const all = Array.from({ length: 100 }, (_, seed) =>
          planLongThrow(groundOf(seed), thrown, ms, seeded(seed * 7919 + choice)),
        );
        for (const die of thrown.keys()) {
          const moves = all.flatMap((each) => each[die] ?? []).filter((move) => !isTossed(move));
          if (moves.length < 50) continue;
          // In the last quarter of a second it comes to lie on it.
          for (let before = 250; before < 1000; before += 50) {
            // How far the number it ends on is in front. At -1 it is at the back, so 7 minus it is in front.
            const fronts = moves.map(({ ms: time, poses }) => {
              return poses.findLast(({ at }) => at * time <= time - before)?.turn[8] ?? 0;
            });
            // By chance each would be 1 in 6. Over many throws the most is 0.45, and 0.35 for the back. So these
            // limits only guard against a fixed relation that comes back. The other four faces are not checked.
            const share = (is: (front: number) => boolean) =>
              fronts.filter(is).length / moves.length;
            expect(share((front) => front > 0.9)).toBeLessThan(0.6);
            expect(share((front) => front < -0.9)).toBeLessThan(0.5);
          }
        }
      }
    },
  );

  describe.each(['390 x 844', '412 x 915', '430 x 932'] as const)(
    'and a die has none, at %s',
    (size) => {
      const all = Array.from({ length: 60 }, (_, seed) =>
        // Die 5 rolls around it in half of them.
        planLongThrow(
          STUDIO_GROUNDS[size],
          thrownWith(seed % 2 ? [0, 2, 3] : [0, 2, 3, 4]),
          ms,
          seeded(seed * 7919),
        ),
      ).map((moves) => moves[1] as Move);
      const tossed = all.filter(isTossed);

      test('it is tossed: it comes down on its place, and lands there again and again', () => {
        expect(tossed.length).toBeGreaterThan(all.length / 4);
        for (const { ms: time, poses, hits } of tossed) {
          expect(Math.hypot(poses[0]?.x ?? 0, poses[0]?.y ?? 0)).toBeGreaterThan(1);
          const down = hits.filter(({ force }) => force > 0.1).map(({ at }) => at);
          expect(down.length).toBeGreaterThanOrEqual(ms / 400);
          for (const at of down.slice(0, -1))
            expect(poseAt({ ms: time, poses, hits }, at).height).toBeLessThan(0.3);
        }
      });

      test('it stays as long in the air as others roll, and is felt until its end', () => {
        for (const { ms: time, hits } of tossed) {
          expect(time).toBeGreaterThan(ms * 0.85);
          expect(time).toBeLessThan(ms - 90);
          const felt = hits.filter(({ force }) => force >= 0.25).map(({ at }) => at);
          for (const [index, at] of felt.slice(1).entries()) {
            expect(at - (felt[index] as number)).toBeLessThan(400);
          }
          expect(time - (felt.at(-1) ?? 0)).toBeLessThan(60);
        }
      });

      test('it lands on an edge each time, and only the last time flat, with one knock', () => {
        for (const { ms: time, poses, hits } of tossed) {
          for (const [index, { at }] of hits.slice(0, -2).entries()) {
            const next = poses.find((pose) => pose.at * time >= at);
            // Two faces are as far in front, and the third is on a side. Flat, one would have 1.
            const [side = 9, less = 9, most = 9] = [6, 7, 8]
              .map((part) => Math.abs(next?.turn[part] ?? 9))
              .sort((a, b) => a - b);
            expect(side).toBeLessThan(0.1);
            expect(less).toBeGreaterThan(0.5);
            expect(most).toBeLessThan(0.87);
            expect((hits[index + 1]?.at ?? 0) - at).toBeGreaterThan(150);
          }
        }
      });

      test('it hardly comes over the dice beside it, and ends flat', () => {
        for (const { ms: time, poses, hits } of tossed) {
          for (const { at, turn } of poses) {
            if (at * time < (hits[0]?.at ?? 0)) continue;
            // From its middle to where its picture ends on the left and on the right. A flat one has 0.5.
            const half = (Math.abs(turn[0]) + Math.abs(turn[1]) + Math.abs(turn[2])) / 2;
            expect(half).toBeLessThan(0.71);
          }
          expect(poses.at(-1)?.turn).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
        }
      });

      test('it turns on from jump to jump, without a jerk', () => {
        for (const move of tossed) expect(mostTurned(move)).toBeLessThan(0.3);
      });

      test('at the top of a jump any of at least four faces is in front, so none tells how it ends', () => {
        const fronts = [1, 2, 3, 4].map(() => new Map<string, number>());
        let count = 0;
        for (let seed = 1; seed <= 400; seed++) {
          const held = thrownWith([0, 2, 3, 4]);
          const move = planLongThrow(
            STUDIO_GROUNDS[size],
            held,
            ms,
            seeded(seed * 7919),
          )[1] as Move;
          if (!isTossed(move)) continue;
          count++;
          const down = move.hits.slice(0, -1).map(({ at }) => at);
          for (const [index, seen] of fronts.entries()) {
            // The last jump ends flat, so this starts with the one before.
            const [from = 0, to = 0] = down.slice(-3 - index);
            const top = (from + to) / 2 / move.ms;
            const pose = move.poses.reduce((a, b) =>
              Math.abs(b.at - top) < Math.abs(a.at - top) ? b : a,
            );
            const toViewer = [pose.turn[6], pose.turn[7], pose.turn[8]].map((part = 0) =>
              Math.round(part),
            );
            expect(toViewer.filter(Boolean)).toHaveLength(1);
            seen.set(`${toViewer}`, (seen.get(`${toViewer}`) ?? 0) + 1);
          }
        }
        for (const seen of fronts) {
          expect(
            [...seen.values()].filter((times) => times > count / 25).length,
          ).toBeGreaterThanOrEqual(4);
          expect(Math.max(...seen.values())).toBeLessThan(count / 2);
        }
      });

      test('it does not jump so high that it goes out of sight, each time a little lower', () => {
        const sumOf = (row: number[]) => row.reduce((sum, part) => sum + Math.abs(part), 0);
        for (const { ms: time, poses, hits } of tossed) {
          const down = [...hits.filter(({ force }) => force > 0.1).map(({ at }) => at)];
          const jumps = down.slice(1).map((end, index) => {
            const from = down[index] as number;
            const inAir = poses.filter(({ at }) => at * time > from && at * time < end);
            // How far the lowest corner is from the table, and where the picture ends at the top. In the air
            // it is drawn a little larger. See `middle` and `bodyFrame`.
            const room = inAir.map(({ height, turn }) => height - (sumOf(turn.slice(6)) - 1) / 2);
            const tops = inAir.map(
              ({ height, turn }) =>
                height * 0.95 + (sumOf(turn.slice(3, 6)) / 2) * (1 + height * 0.14),
            );
            return { room: Math.max(...room), top: Math.max(...tops) };
          });
          for (const { room, top } of jumps) {
            expect(room).toBeGreaterThan(0.1);
            // On a phone of 412 x 915 Studio shows 1.04 die above the middle of this one.
            expect(top).toBeLessThan(1.04);
          }
          expect(jumps.at(-1)?.room).toBeLessThan(jumps[0]?.room as number);
        }
      });
    },
  );
});

describe.each(Object.entries(LENGTHS))('in one row, a throw that rolls %s', (_, ms) => {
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
    let long = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const moves = planLongThrow(IN_A_ROW, thrownWith([]), ms, seeded(seed * 7919));
      const pulses = pulsesOf(
        moves.flatMap((move) => move?.hits ?? []),
        pulseGap(ms),
      );
      // The first one is the fall.
      const waits = pulses.filter((_, index) => index % 2 === 1).slice(1);
      if (Math.max(...waits) >= 500) long++;
    }
    // About 1 in 1,000.
    expect(long).toBeLessThanOrEqual(2);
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
