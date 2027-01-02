import type { Hit, Move, Pose, Rotation } from './throw.ts';

/** Where a die lies, in die sizes from the middle of the ground. The angle is in degrees. */
export type Place = { readonly x: number; readonly y: number; readonly angle: number };

/** What dice roll on. It knows no numbers, so a path cannot either. */
export type Ground = {
  /** For each of the five dice. */
  readonly places: readonly Place[];
  /** If held dice stay in their places, so that the others bounce off them. */
  readonly keepsHeld: boolean;
  /** How far from the middle of the ground the middle of a die may go. */
  readonly edge:
    | { readonly radius: number }
    | {
        readonly left: number;
        readonly right: number;
        readonly top: number;
        readonly bottom: number;
      };
};

/** Milliseconds between two moments that we work out. */
const TICK = 1000 / 60;
/** Dice bounce apart when their middles are this close, or sooner when they end up even closer. */
const APART = 1.35;
/** A throw in which dice come this much closer, or this far over the edge, is tried again, so often. */
const SLACK = 0.12;
const TRIES = 8;
/** The same when a die turns back so many times in so many milliseconds: it has no room, so it shakes. */
const SHAKES = { turns: 8, ms: 500 };
/** A die that no try gives room jumps above its place. A jump takes about so many milliseconds, and it goes
 * this much as high as others do in that time, or Studio cuts off its top on a phone. */
const TOSS = { ms: 240, height: 0.5 };
/** A die twists a quarter in so many milliseconds: before it bounces back, at the top of a toss, and once
 * at most so long before its end. Without these twists it would show the same number each time that it is
 * as far from its end. */
const TWIST = { ms: 150, beforeEnd: 200 };
/** After a die fell flat it still rattles a moment. */
const RATTLE = { ms: 45, height: 0.03 };
/** Before the end of a throw the last die lies still, so that its last knock can be heard. */
const QUIET = 105;
/** Dice that stay close bump again and again. Within this time that sounds as one. */
const ONE_BUMP = 90;
/** With less room than this on its way, in die sizes, a die would shake between two others and not roll. */
const LEAST_ROOM = 0.25;
/** How fast dice fly in, in die sizes a second. */
const FLIGHT = 4.2;

/** How dice come to rest in a throw that is not short. Times in milliseconds, speeds in die sizes a second. */
type Shape = {
  readonly fall: number;
  readonly bounces: readonly number[];
  readonly slowest: number;
  readonly fastest: number;
};
const LONGER: Shape = { fall: 290, bounces: [350, 240], slowest: 2.3, fastest: 3.6 };
const LONG: Shape = { fall: 320, bounces: [430, 330, 240], slowest: 1.9, fastest: 3.3 };
/** From here on there is time for one more bounce. */
const LONG_FROM = 2000;

const FLAT: Rotation = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** First turns like `b`, then like `a`. */
function after(a: Rotation, b: Rotation): Rotation {
  const cell = (row: 0 | 3 | 6, column: 0 | 1 | 2) =>
    a[row] * b[column] +
    (a[row + 1] as number) * (b[column + 3] as number) +
    (a[row + 2] as number) * (b[column + 6] as number);
  return [
    ...[cell(0, 0), cell(0, 1), cell(0, 2)],
    ...[cell(3, 0), cell(3, 1), cell(3, 2)],
    ...[cell(6, 0), cell(6, 1), cell(6, 2)],
  ] as unknown as Rotation;
}

/** Around an axis of length 1 that lies on the table. */
function tip(x: number, y: number, angle: number): Rotation {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const rest = 1 - cos;
  return [
    ...([rest * x * x + cos, rest * x * y, sin * y] as const),
    ...([rest * x * y, rest * y * y + cos, -sin * x] as const),
    ...([-sin * y, sin * x, cos] as const),
  ];
}

const spin = (angle: number): Rotation => {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return [cos, -sin, 0, sin, cos, 0, 0, 0, 1];
};

/** From 0 to 1, slow at both ends. */
const smooth = (part: number) => {
  const inside = Math.min(1, Math.max(0, part));
  return inside ** 2 * (3 - 2 * inside);
};
/** Of the quarters that a die can twist, by chance: to the left, to the right or not at all. */
const anyTwist = (random: () => number) => Math.floor(random() * 3) - 1;

/** How much higher than flat the middle of a die is that touches the table, on an edge or a corner. */
const lift = (turn: Rotation) =>
  (Math.abs(turn[6]) + Math.abs(turn[7]) + Math.abs(turn[8]) - 1) / 2;

/** How high a die gets when it is in the air for so long. */
const topOf = (ms: number) => 6e-6 * ms ** 2;
/** What falls from higher hits harder. */
const forceOf = (height: number) => Math.min(1, Math.sqrt(height / 2));

type Moment = {
  at: number;
  x: number;
  y: number;
  height: number;
  turn: Rotation;
  isRolling: boolean;
};

type Rolling = {
  place: Place;
  x: number;
  y: number;
  /** Where it goes, as a direction of length 1. */
  toX: number;
  toY: number;
  turn: Rotation;
  /** How far it goes in a quarter turn. Less than 1, because dice also slide. */
  quarter: number;
  spin: number;
  top: number;
  /** When it touches the table between its jumps. */
  landings: number[];
  first: number;
  last: number;
  end: number;
  bumpedAt: number;
  moments: Moment[];
  bumps: Hit[];
  /** The quarters it twists, and when that is done. */
  twist: number;
  twistedAt: number;
  /** It stays above its place once it came down, so for the others it lies there. */
  isTossed: boolean;
  /** How many quarters a tossed die twists in each jump, the last jump first: -1, 0 or 1. */
  twists: number[];
};

/** Each side on which this is over the edge: how far, and the way back in. In a corner that is two. */
function outside(edge: Ground['edge'], x: number, y: number) {
  if ('radius' in edge) {
    const far = Math.hypot(x, y);
    return far > edge.radius ? [{ by: far - edge.radius, x: -x / far, y: -y / far }] : [];
  }
  return [
    { by: edge.left - x, x: 1, y: 0 },
    { by: x - edge.right, x: -1, y: 0 },
    { by: edge.top - y, x: 0, y: 1 },
    { by: y - edge.bottom, x: 0, y: -1 },
  ].filter(({ by }) => by > 0);
}

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

/** As far apart as dice can stay when they also have to end in these places. */
function apartOn({ places }: Ground): number {
  const gaps = places.flatMap((one, index) =>
    places.slice(index + 1).map((other) => distance(one, other)),
  );
  return Math.min(APART, ...gaps.map((gap) => gap - 0.02));
}

/** If a die that ends in `place` can come from there along this way, with `others` and the edge around it. */
function hasRoom(
  place: Place,
  way: number,
  others: readonly Place[],
  edge: Ground['edge'],
  apart: number,
): boolean {
  const before = {
    x: place.x - LEAST_ROOM * Math.cos(way),
    y: place.y - LEAST_ROOM * Math.sin(way),
  };
  // Some lie a little over the edge already.
  const over = (at: { x: number; y: number }) =>
    outside(edge, at.x, at.y).reduce((sum, { by }) => sum + by, 0);
  return others.every((other) => distance(before, other) >= apart) && over(before) <= over(place);
}

/**
 * Works out a throw that is not short, from its end to its start: from dice that lie still to dice that
 * fly in from one side. So where they end is given, and what the dice show is not even known here. On
 * the table, dice that meet and dice that reach the edge bounce back, so none lands on another one.
 * They may cross only while they fly in. `random` only makes throws look different.
 * A die that still shakes in the best try is tossed: it jumps above its place. The others are then
 * worked out again.
 */
export function planLongThrow(
  ground: Ground,
  thrown: readonly boolean[],
  ms: number,
  random: () => number,
): (Move | null)[] {
  const apart = apartOn(ground);
  const tossed = new Set<number>();
  for (;;) {
    let best = attempt(ground, thrown, ms, apart, random, tossed);
    for (let tries = 1; tries < TRIES && !isFine(best, apart); tries++) {
      const next = attempt(ground, thrown, ms, apart, random, tossed);
      const calmer = best.shaking.length - next.shaking.length;
      if (calmer > 0 || (calmer === 0 && next.clearance > best.clearance)) best = next;
    }
    // At the latest this ends when all are tossed.
    if (best.shaking.length === 0) return best.dice.map((die) => die && moveOf(die));
    for (const die of best.shaking) tossed.add(die);
  }
}

const isFine = ({ shaking, clearance }: ReturnType<typeof attempt>, apart: number) =>
  shaking.length === 0 && clearance >= apart - SLACK;

function attempt(
  { places, keepsHeld, edge }: Ground,
  thrown: readonly boolean[],
  ms: number,
  apart: number,
  random: () => number,
  tossed: ReadonlySet<number>,
) {
  const between = (low: number, high: number) => low + (high - low) * random();
  const shape = ms < LONG_FROM ? LONGER : LONG;
  const latest = ms - QUIET - RATTLE.ms;
  const heading = (random() < 0.5 ? 0 : Math.PI) + between(-0.5, 0.5);

  const held = places.filter((_, index) => keepsHeld && !thrown[index]);
  const chosen: { place: Place; way: number }[] = [];
  const dice = places.map((place, index): Rolling | null => {
    if (!thrown[index]) return null;
    const isTossed = tossed.has(index);
    const end = latest * between(0.93, 1);
    let time = 0;
    const bounces = isTossed ? jumpsIn(end - shape.fall) : shape.bounces;
    const jumps = [shape.fall, ...bounces].map((jump) => jump * (isTossed ? 1 : between(0.9, 1.1)));
    const landings = jumps.map((jump) => {
      time += jump;
      return time;
    });
    // Its last turn is over one edge. Of the four ways to do that, one that goes about as thrown.
    const ways = [0, 90, 180, 270].map((quarter) => {
      const way = ((place.angle + quarter) * Math.PI) / 180;
      // Dice that roll along the same line keep each other in, unless one of them leaves it.
      const along = chosen.filter((other) => Math.abs(Math.sin(other.way - way)) < 0.1);
      const others = [...held, ...along.map((other) => other.place)];
      const fits = Math.cos(way - heading) + between(-0.9, 0.9);
      // More than any two differ. Without room on all four, the one that fits best is still taken.
      return { way, fits: hasRoom(place, way, others, edge, apart) ? fits : fits - 4 };
    });
    const best = ways.reduce((a, b) => (b.fits > a.fits ? b : a));
    // Turned this way, a tossed die never comes over the dice beside it.
    const way = isTossed ? ((place.angle + (random() < 0.5 ? 90 : 270)) * Math.PI) / 180 : best.way;
    chosen.push({ place, way });
    return {
      place,
      x: place.x,
      y: place.y,
      toX: Math.cos(way),
      toY: Math.sin(way),
      turn: FLAT,
      quarter: between(0.55, 0.75),
      spin: between(-2, 2),
      top: between(1.6, 1.95),
      landings,
      first: landings[0] as number,
      last: time,
      end,
      bumpedAt: 0,
      moments: [],
      bumps: [],
      twist: anyTwist(random),
      twistedAt: end - between(0, TWIST.beforeEnd),
      isTossed,
      twists: isTossed ? bounces.map(() => anyTwist(random)) : [],
    };
  });

  /** How close two dice ever come. */
  let closest = Number.POSITIVE_INFINITY;
  let farthest = 0;
  const isDown = (die: Rolling, at: number) => at >= die.first;
  const moves = (die: Rolling, at: number) => !die.isTossed && isDown(die, at) && at <= die.end;

  function bump(die: Rolling, at: number, force: number) {
    if (force > 0.1 && Math.abs(die.bumpedAt - at) > ONE_BUMP) die.bumps.push({ at, force });
    die.bumpedAt = at;
  }
  function turnBy(die: Rolling, at: number, x: number, y: number) {
    const [toX, toY] = [die.toX + x, die.toY + y];
    const size = Math.hypot(toX, toY) || 1;
    const isTwisting = die.twistedAt >= at && die.twistedAt - at <= TWIST.ms;
    if (toX * die.toX + toY * die.toY < 0 && !isTwisting) {
      die.twist = anyTwist(random);
      die.twistedAt = at - TICK;
    }
    die.toX = toX / size;
    die.toY = toY / size;
  }

  /** Time goes backwards here, so dice that come closer are those that move away from each other. */
  function meet(die: Rolling, other: Rolling | Place, isOther: boolean, at: number) {
    const gap = distance(die, other);
    closest = Math.min(closest, gap);
    if (gap >= apart) return;
    const [x, y] = [(die.x - other.x) / gap, (die.y - other.y) / gap];
    const mine = die.toX * x + die.toY * y;
    const theirs = isOther ? (other as Rolling).toX * x + (other as Rolling).toY * y : -mine;
    const speed = mine - theirs;
    if (speed <= 0) return;
    turnBy(die, at, -speed * x, -speed * y);
    bump(die, at, Math.min(0.5, 0.35 * speed));
    if (isOther) {
      turnBy(other as Rolling, at, speed * x, speed * y);
      bump(other as Rolling, at, 0);
    }
  }

  for (let tick = Math.floor(latest / TICK); tick >= 0; tick--) {
    const at = tick * TICK;
    for (const die of dice) if (die && at <= die.end) stepBack(die, at, shape, heading);
    dice.forEach((die, index) => {
      if (!die || !moves(die, at)) return;
      for (const side of outside(edge, die.x, die.y)) {
        const speed = die.toX * side.x + die.toY * side.y;
        farthest = Math.max(farthest, side.by);
        // Time goes backwards, so a die that goes inwards came from further outside.
        if (speed <= 0) continue;
        turnBy(die, at, -2 * speed * side.x, -2 * speed * side.y);
        bump(die, at, speed / 2);
      }
      places.forEach((place, second) => {
        const other = dice[second];
        if (second === index) return;
        if (!other) {
          if (keepsHeld) meet(die, place, false, at);
        } else if (!moves(other, at)) {
          if (isDown(other, at)) meet(die, place, false, at);
        } else if (second > index) meet(die, other, true, at);
      });
    });
  }
  const shakes = (index: number) => turnsBack(dice[index]?.moments ?? []) >= SHAKES.turns;
  return {
    dice,
    shaking: [...dice.keys()].filter(shakes),
    clearance: closest - farthest,
  };
}

/** How often a die turns back in `SHAKES.ms`, when it does that most. Later it may roll on. */
function turnsBack(moments: readonly Moment[]): number {
  const times = moments.flatMap(({ at, x, y }, index) => {
    const [next, last] = [moments[index - 1], moments[index + 1]];
    const isBack = next && last && (next.x - x) * (x - last.x) + (next.y - y) * (y - last.y) < 0;
    return isBack ? [at] : [];
  });
  const from = (late: number) => times.filter((at) => at <= late && at > late - SHAKES.ms);
  return Math.max(0, ...times.map((late) => from(late).length));
}

/** Jumps that fill this time together, each a little shorter than the one before. */
function jumpsIn(ms: number): number[] {
  const count = Math.ceil(ms / TOSS.ms);
  const shrinks = (jump: number) => 1.08 - (0.16 * jump) / (count - 1);
  return Array.from({ length: count }, (_, jump) => (ms / count) * shrinks(jump));
}

/**
 * How a tossed die stands. Each time it lands on an edge and goes on over it, and only the last time flat.
 * So it is flat at the top of a jump, and there it needs the least room above it. In the air it also twists
 * by chance, or the same number would always be in front so many jumps before the end.
 */
function turnOfTossed({ place, toX, toY, landings, twists }: Rolling, at: number): Rotation {
  const next = landings.findIndex((landing) => landing > at);
  if (next < 0) return FLAT;
  const [from, to] = [landings[next - 1] as number, landings[next] as number];
  const left = (to - at) / (to - from);
  const jumps = landings.length - 1 - next;
  const [x, y] = inside(place, -toY, toX);
  const over = (quarters: number) => tip(x, y, (-Math.PI / 2) * quarters);
  const twist = (jump: number, part: number) => spin((Math.PI / 2) * (twists[jump] ?? 0) * part);
  let turn = FLAT;
  for (let jump = 0; jump < jumps; jump++) turn = after(over(1), after(twist(jump, 1), turn));
  // Around the top, where it is flat, because on an edge that would bring a corner up.
  const twisted = after(twist(jumps, smooth(((left - 0.5) * (to - from)) / TWIST.ms + 0.5)), turn);
  // The last time it is nearly flat at the top already.
  return after(over(jumps === 0 ? left ** 3 / 2 : left - 0.5), twisted);
}

/** A direction on the table, for a die that lies at an angle and is turned inside that. */
function inside({ angle }: Place, x: number, y: number): [number, number] {
  const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  return [cos * x + sin * y, cos * y - sin * x];
}

/** Writes down where a die is, and goes one tick back in time. */
function stepBack(die: Rolling, at: number, { slowest, fastest }: Shape, heading: number) {
  const isFalling = at < die.first;
  const isRolling = at >= die.last;
  let height = 0;
  if (isFalling) {
    height = die.top * (1 - (at / die.first) ** 2);
    die.toX = Math.cos(heading);
    die.toY = Math.sin(heading);
  } else if (!isRolling) {
    const next = die.landings.findIndex((landing) => landing > at);
    const [from, to] = [die.landings[next - 1] as number, die.landings[next] as number];
    const part = (at - from) / (to - from);
    height = topOf(to - from) * (die.isTossed ? TOSS.height : 1) * 4 * part * (1 - part);
  }
  if (die.isTossed && !isFalling) die.turn = turnOfTossed(die, at);
  const { x, y, turn } = die;
  die.moments.push({ at, x, y, height: height + lift(turn), turn, isRolling });

  const left = (die.end - at) / (die.end - die.first);
  const speed = isFalling ? FLIGHT : slowest + (fastest - slowest) * left;
  const way = (speed * TICK) / 1000;
  if (isFalling || !die.isTossed) {
    die.x -= die.toX * way;
    die.y -= die.toY * way;
  }
  const [axisX, axisY] = inside(die.place, -die.toY, die.toX);
  const back = tip(axisX, axisY, (-way * Math.PI) / 2 / die.quarter);
  const spun = (die.spin * 3 * Math.max(0, left - 0.35) * TICK) / 1000;
  const since = die.twistedAt - at;
  const twisted = smooth((since + TICK) / TWIST.ms) - smooth(since / TWIST.ms);
  die.turn = after(spin((die.twist * twisted * Math.PI) / 2 - spun), after(back, turn));
}

function moveOf(die: Rolling): Move {
  const { place, end } = die;
  const ms = end + RATTLE.ms;
  const moments = die.moments.reverse();
  const poses = moments.map(
    ({ at, x, y, height, turn }): Pose => ({
      at: at / ms,
      x: x - place.x,
      y: y - place.y,
      height,
      turn,
      easing: 'linear',
    }),
  );
  const lying = { x: 0, y: 0, turn: FLAT, easing: 'linear' };
  for (const [at, height] of [
    [end, 0],
    [end + RATTLE.ms / 2, RATTLE.height],
    [ms, 0],
  ] as const) {
    if (at / ms > (poses.at(-1)?.at ?? 0)) poses.push({ ...lying, at: at / ms, height });
  }

  const jumps = die.landings.map((at, index) => {
    const before = die.landings[index - 1];
    return { at, force: forceOf(before === undefined ? die.top : topOf(at - before)) };
  });
  const hits = [
    ...jumps,
    ...tumbles(moments.filter(({ isRolling }) => isRolling)),
    // A tossed die ends with a landing.
    ...(die.isTossed ? [] : [{ at: end, force: 0.26 }]),
    { at: ms, force: 0.1 },
    ...die.bumps,
  ];
  return { ms, poses, hits: hits.sort((a, b) => a.at - b.at) };
}

/** A die that rolls goes up over an edge, and knocks each time it comes down on a side. */
function tumbles(moments: readonly Moment[]): Hit[] {
  let top = 0;
  return moments.flatMap(({ at, height }, index) => {
    top = Math.max(top, height);
    const [before, next] = [moments[index - 1], moments[index + 1]];
    const isLowest = before && next && height <= before.height && height < next.height;
    if (!isLowest || top - height < 0.02) return [];
    // So much that the motor is also felt for a die that stands askew after a twist.
    const force = 0.66 * Math.sqrt(top - height);
    top = 0;
    return [{ at, force }];
  });
}
