import type { Hit } from '../dice/throw.ts';
import { planKnocks } from './plan.ts';
import { KNOCK_MS, RATE, type Sound, type SoundSet } from './sets.ts';

/** What the browser does for us. */
export type Device = {
  makeContext(): AudioContext;
  load(set: SoundSet): Promise<Float32Array<ArrayBuffer>>;
  isHidden(): boolean;
  /** In milliseconds. Only differences count. */
  now(): number;
  /** Only makes throws sound different. */
  random(): number;
};

export type Speaker = {
  /** The set for the next throws. Loads it, so that it is there in time. */
  choose(sound: Sound): void;
  /** Call this in every tap and key press: only then may a browser start sound. */
  tap(): void;
  /** Call this when the page is shown or hidden. */
  visible(): void;
  /** A throw that starts now. What cannot be heard in time is not heard at all. Dice that do not roll can wait a moment. */
  throw(hits: readonly Hit[]): void;
  /** Lets someone hear a set, as soon as it is there. */
  hear(sound: Sound, hits: readonly Hit[]): void;
  stop(): void;
};

/** In seconds. */
const FADE = 0.01;
/** So much later nobody notices that a knock is late. */
const LATE = 0.03;
/** Dice that are put down, for less motion, are all there within this time. Dice that roll take longer. */
const PUT_DOWN_MS = 100;
/** On the screen those do not move, so their sound may wait this long for a browser that has to start it. */
const WAITS = 0.3;

/** Plays throws. Nothing that goes wrong here may hold up the game, so then it is silent. */
export function speakerOn(device: Device): Speaker {
  const sets = new Map<SoundSet, Promise<Float32Array<ArrayBuffer>>>();
  let chosen: Sound = 'none';
  let context: AudioContext | null = null;
  let playing: { bus: GainNode; sources: AudioBufferSourceNode[] } | null = null;
  /** Goes up with every throw and stop, so that what comes late knows it. */
  let turn = 0;

  function load(set: SoundSet) {
    const known = sets.get(set);
    if (known) return known;
    const loading = device.load(set);
    sets.set(set, loading);
    loading.catch(() => sets.delete(set));
    return loading;
  }

  async function resume(): Promise<void> {
    if (context?.state !== 'running' && !device.isHidden()) await context?.resume();
  }

  function stop() {
    turn++;
    if (!playing || !context) return;
    const end = context.currentTime + FADE;
    playing.bus.gain.setValueAtTime(1, context.currentTime);
    playing.bus.gain.linearRampToValueAtTime(0, end);
    for (const source of playing.sources) source.stop(end);
    playing = null;
  }

  function schedule(
    hits: readonly Hit[],
    set: SoundSet,
    samples: Float32Array<ArrayBuffer>,
    late: number,
  ) {
    if (context?.state !== 'running' || device.isHidden()) return;
    const bus = context.createGain();
    bus.connect(context.destination);
    const buffer = context.createBuffer(1, samples.length, RATE);
    buffer.copyToChannel(samples, 0);
    const knocks = planKnocks(hits, set, device.random);
    // Some headphones are slow. Start earlier for them, but never so early that the first is lost.
    const room = Math.max(0, (knocks[0]?.at ?? 0) / 1000 - late);
    const start = context.currentTime - late - Math.min(context.outputLatency ?? 0, room);
    const sources: AudioBufferSourceNode[] = [];
    for (const { at, recording, speed, volume } of knocks) {
      const time = start + at / 1000;
      if (time < context.currentTime - LATE) continue;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.playbackRate.value = speed;
      gain.gain.value = volume;
      source.connect(gain).connect(bus);
      source.start(
        Math.max(time, context.currentTime),
        (recording * KNOCK_MS) / 1000,
        KNOCK_MS / 1000,
      );
      sources.push(source);
    }
    playing = { bus, sources };
  }

  async function play(sound: Sound, hits: readonly Hit[], waits: boolean): Promise<void> {
    stop();
    if (sound === 'none') return;
    const mine = turn;
    const called = device.now();
    try {
      const [samples] = await Promise.all([load(sound), resume()]);
      const passed = (device.now() - called) / 1000;
      const isPutDown = hits.every(({ at }) => at < PUT_DOWN_MS);
      const late = waits || (isPutDown && passed <= WAITS) ? 0 : passed;
      if (mine === turn) schedule(hits, sound, samples, late);
    } catch {
      // Silent. The next throw tries again.
    }
  }

  return {
    choose(sound) {
      chosen = sound;
      if (sound !== 'none') load(sound).catch(() => {});
    },
    tap() {
      if (chosen === 'none') return;
      try {
        if (!context || context.state === 'closed') context = device.makeContext();
        resume().catch(() => {});
      } catch {
        context = null;
      }
    },
    visible() {
      if (device.isHidden()) {
        stop();
        context?.suspend().catch(() => {});
      } else resume().catch(() => {});
    },
    throw: (hits) => void play(chosen, hits, false),
    hear(sound, hits) {
      this.choose(sound);
      this.tap();
      void play(sound, hits, true);
    },
    stop,
  };
}
