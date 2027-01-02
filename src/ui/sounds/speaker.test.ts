import { beforeEach, describe, expect, test } from 'vitest';
import { type Hit, putDown } from '../dice/throw.ts';
import { KNOCK_MS, KNOCKS, RATE } from './sets.ts';
import { type Device, speakerOn } from './speaker.ts';

const HITS: Hit[] = [
  { at: 300, force: 1 },
  { at: 700, force: 0.5 },
];
type Played = { at: number; stoppedAt: number | null };

/** A browser in which the test says what time it is and what the phone does. */
function device() {
  const played: Played[] = [];
  const made: FakeContext[] = [];
  const loaded: string[] = [];
  const param = () => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = () => ({ gain: param(), connect: <T>(to: T) => to, disconnect() {} });
  class FakeContext {
    state = 'suspended';
    currentTime = 10;
    outputLatency: number | undefined = 0;
    destination = {};
    /** What the next `resume` does. */
    allows = true;
    constructor() {
      made.push(this);
    }
    createGain = node;
    createBuffer = (_: number, length: number) => ({
      length,
      copyToChannel() {},
    });
    createBufferSource() {
      const sound: Played = { at: -1, stoppedAt: null };
      return {
        ...node(),
        playbackRate: param(),
        buffer: null,
        start(at: number) {
          sound.at = at;
          played.push(sound);
        },
        stop(at: number) {
          sound.stoppedAt = at;
        },
      };
    }
    async resume() {
      if (this.allows) this.state = 'running';
      else throw new Error('Not now');
    }
    async suspend() {
      this.state = 'suspended';
    }
  }
  const world = {
    played,
    made,
    loaded,
    hidden: false,
    ms: 0,
    broken: false,
    load: async (_: string): Promise<Float32Array<ArrayBuffer>> =>
      new Float32Array((KNOCKS * KNOCK_MS * RATE) / 1000),
    get context() {
      return made.at(-1) as FakeContext;
    },
  };
  const fake: Device = {
    makeContext() {
      if (world.broken) throw new Error('No sound here');
      return new FakeContext() as unknown as AudioContext;
    },
    load(set) {
      loaded.push(set);
      return world.load(set);
    },
    isHidden: () => world.hidden,
    now: () => world.ms,
    random: () => 0.5,
  };
  return { world, speaker: speakerOn(fake) };
}
const settle = async () => {
  for (let turn = 0; turn < 10; turn++) await null;
};

let { world, speaker } = device();
beforeEach(() => {
  ({ world, speaker } = device());
});
/** As after the first tap in the app. */
async function ready() {
  speaker.choose('wood');
  speaker.tap();
  await settle();
}
const times = () => world.played.map(({ at }) => at);

describe('sound', () => {
  test('follows the hits of the throw', async () => {
    await ready();
    speaker.throw(HITS);
    await settle();
    expect(times()).toEqual([10.3, 10.7]);
  });

  test('comes only after a tap, and is not caught up', async () => {
    speaker.choose('wood');
    await settle();
    speaker.throw(HITS);
    await settle();
    expect(world.made).toHaveLength(0);
    world.ms = 2000;
    speaker.tap();
    await settle();
    expect(world.played).toEqual([]);
  });

  test('comes with the very first tap, when that tap rolls', async () => {
    speaker.choose('wood');
    speaker.tap();
    speaker.throw(HITS);
    await settle();
    expect(times()).toEqual([10.3, 10.7]);
  });

  test('of a hit that is over is dropped, and the rest stays in time', async () => {
    let answer = (_: Float32Array<ArrayBuffer>) => {};
    world.load = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    await ready();
    speaker.throw(HITS);
    world.ms = 500;
    answer(new Float32Array(10));
    await settle();
    expect(times()).toHaveLength(1);
    expect(times()[0]).toBeCloseTo(10.2);
  });

  describe('with less motion, when the first tap rolls and the browser needs time to start', () => {
    /** As late as they can come. */
    const LAST = putDown(() => 1 - Number.EPSILON, 5);
    /** Rolls with the first tap. Sound starts `ms` later. */
    async function firstRoll(hits: readonly Hit[], ms: number) {
      speaker.choose('wood');
      await settle();
      speaker.tap();
      world.context.state = 'suspended';
      let start = () => {};
      world.context.resume = () =>
        new Promise((resolve) => {
          start = () => {
            world.context.state = 'running';
            resolve();
          };
        });
      speaker.throw(hits);
      await settle();
      world.ms = ms;
      start();
      await settle();
    }

    test('all dice that are put down are heard, up to 0.3 seconds later', async () => {
      await firstRoll(LAST, 300);
      expect(times()).toHaveLength(5);
      expect(times()[0]).toBeCloseTo(10.016);
      expect(times()[4]).toBeCloseTo(10.096);
    });

    test('later than that it stays silent', async () => {
      await firstRoll(LAST, 301);
      expect(times()).toEqual([]);
    });

    test('dice that roll only give what is left, in time', async () => {
      await firstRoll([{ at: 100, force: 1 }, ...HITS], 250);
      expect(times()).toHaveLength(2);
      expect(times()[0]).toBeCloseTo(10.05);
      expect(times()[1]).toBeCloseTo(10.45);
    });
  });

  test('is earlier on a device that is slow to play, such as Bluetooth', async () => {
    await ready();
    world.context.outputLatency = 0.2;
    speaker.throw(HITS);
    await settle();
    expect(times()[0]).toBeCloseTo(10.1);
    expect(times()[1]).toBeCloseTo(10.5);
  });

  test('never loses its first hit to that', async () => {
    await ready();
    world.context.outputLatency = 0.2;
    speaker.throw([
      { at: 0, force: 1 },
      { at: 60, force: 1 },
    ]);
    await settle();
    expect(times()).toEqual([10, 10.06]);
  });

  test('works in a browser that does not tell how slow it is', async () => {
    await ready();
    world.context.outputLatency = undefined;
    speaker.throw(HITS);
    await settle();
    expect(times()).toEqual([10.3, 10.7]);
  });

  test('stops within 10 ms, also what is still to come', async () => {
    await ready();
    speaker.throw(HITS);
    await settle();
    world.context.currentTime = 10.35;
    speaker.stop();
    for (const { stoppedAt } of world.played) expect(stoppedAt).toBeCloseTo(10.36);
  });

  test('of a throw that stopped before its set was there never comes', async () => {
    speaker.choose('wood');
    speaker.tap();
    speaker.throw(HITS);
    speaker.stop();
    await settle();
    expect(world.played).toEqual([]);
  });

  test('of a new throw takes the place of the one before', async () => {
    await ready();
    speaker.throw(HITS);
    await settle();
    speaker.throw(HITS);
    await settle();
    expect(world.played.map(({ stoppedAt }) => stoppedAt !== null)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});

describe('a page that nobody sees', () => {
  test('stops all sound and lets the speaker go', async () => {
    await ready();
    speaker.throw(HITS);
    await settle();
    world.hidden = true;
    speaker.visible();
    await settle();
    expect(world.played.every(({ stoppedAt }) => stoppedAt !== null)).toBe(true);
    expect(world.context.state).toBe('suspended');
  });

  test('plays nothing when a bot rolls, also not when it is seen again', async () => {
    await ready();
    world.hidden = true;
    speaker.visible();
    speaker.throw(HITS);
    await settle();
    world.hidden = false;
    speaker.visible();
    await settle();
    expect(world.played).toEqual([]);
    speaker.throw(HITS);
    await settle();
    expect(world.played).toHaveLength(2);
  });
});

test('a roll just after the page is hidden is silent, also when the speaker is slow to stop', async () => {
  await ready();
  world.context.suspend = () => new Promise(() => {});
  world.hidden = true;
  speaker.visible();
  speaker.throw(HITS);
  await settle();
  expect(world.context.state).toBe('running');
  expect(world.played).toEqual([]);
});

describe('after an interruption', () => {
  test('such as a call, sound comes back with the next tap', async () => {
    await ready();
    world.context.state = 'interrupted';
    world.context.allows = false;
    speaker.throw(HITS);
    await settle();
    expect(world.played).toEqual([]);
    world.context.allows = true;
    speaker.tap();
    speaker.throw(HITS);
    await settle();
    expect(world.played).toHaveLength(2);
    expect(world.made).toHaveLength(1);
  });

  test('that ends the sound for good, a tap makes it new', async () => {
    await ready();
    world.context.state = 'closed';
    speaker.tap();
    speaker.throw(HITS);
    await settle();
    expect(world.made).toHaveLength(2);
    expect(world.played).toHaveLength(2);
  });
});

describe('choosing', () => {
  test('none loads nothing, asks for no speaker and is silent', async () => {
    speaker.choose('none');
    speaker.tap();
    speaker.throw(HITS);
    await settle();
    expect([world.made, world.loaded, world.played]).toEqual([[], [], []]);
  });

  test('a set loads it once, and no other', async () => {
    await ready();
    speaker.choose('wood');
    speaker.throw(HITS);
    await settle();
    expect(world.loaded).toEqual(['wood']);
  });

  test('a set lets you hear it whole, also when it comes late', async () => {
    let answer = (_: Float32Array<ArrayBuffer>) => {};
    world.load = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    speaker.tap();
    speaker.hear('felt', HITS);
    world.ms = 3000;
    answer(new Float32Array(10));
    await settle();
    expect(times()).toEqual([10.3, 10.7]);
  });

  test('another set before the first one came plays only the last', async () => {
    const answers: ((samples: Float32Array<ArrayBuffer>) => void)[] = [];
    world.load = () => new Promise((resolve) => answers.push(resolve));
    speaker.tap();
    speaker.hear('leather', HITS);
    speaker.hear('felt', HITS);
    expect(answers).toHaveLength(2);
    answers[1]?.(new Float32Array(10));
    answers[0]?.(new Float32Array(10));
    await settle();
    expect(world.played).toHaveLength(2);
    speaker.hear('none', HITS);
    await settle();
    expect(world.played).toHaveLength(2);
    expect(world.played.every(({ stoppedAt }) => stoppedAt !== null)).toBe(true);
  });
});

describe('never holds up the game:', () => {
  test('a set that cannot be loaded is silent, and is asked for again the next time', async () => {
    const works = world.load;
    world.load = async () => {
      throw new Error('Offline');
    };
    await ready();
    speaker.throw(HITS);
    await settle();
    expect(world.played).toEqual([]);
    world.load = works;
    speaker.throw(HITS);
    await settle();
    speaker.throw(HITS);
    await settle();
    expect(world.played.length).toBeGreaterThan(0);
  });

  test('a device without sound', async () => {
    world.broken = true;
    await ready();
    speaker.throw(HITS);
    speaker.visible();
    speaker.stop();
    await settle();
    expect(world.played).toEqual([]);
  });
});
