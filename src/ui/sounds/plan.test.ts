import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { planMove, putDown, THROW_MS } from '../dice/throw.ts';
import { ROLL_MS } from '../dice/use-throw.ts';
import { seeded } from '../testing.ts';
import { arcade } from './arcade.ts';
import { planKnocks, samplesOf } from './plan.ts';
import { KNOCK_MS, KNOCKS, RATE, SOUNDS, type SoundSet } from './sets.ts';
import { hitsOfDice, mix } from './testing.ts';

const SETS = SOUNDS.filter((sound) => sound !== 'none');
const RECORDED = SETS.filter((set) => set !== 'arcade');
const pathOf = (set: SoundSet) => resolve(import.meta.dirname, `${set}.wav`);
const samples = (set: SoundSet) => {
  if (set === 'arcade') return arcade();
  const file = readFileSync(pathOf(set));
  return samplesOf(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
};
const LENGTHS = Object.values(ROLL_MS);
function planned(set: SoundSet, count: number, rollMs: number = THROW_MS, throws = 60) {
  const random = seeded(1);
  return Array.from({ length: throws }, () =>
    planKnocks(hitsOfDice(count, random, rollMs), set, random),
  );
}

describe.each(SETS)('a throw on %s', (set) => {
  test('has a knock at every hit, and with more dice more of them', () => {
    const hits = hitsOfDice(5);
    const ats = planKnocks(hits, set, Math.random).map(({ at }) => at);
    for (const { at } of hits) expect(ats).toContain(at);
    const count = (dice: number) => planKnocks(hitsOfDice(dice), set, Math.random).length;
    expect(count(1)).toBeLessThan(count(3));
    expect(count(3)).toBeLessThan(count(5));
  });

  test('never repeats a knock right after itself, and differs each time', () => {
    for (const knocks of planned(set, 5)) {
      const recordings = knocks.map(({ recording }) => recording);
      expect(recordings.every((each, index) => each !== recordings[index - 1])).toBe(true);
      for (const recording of recordings) expect(recording).toBeLessThan(KNOCKS);
    }
    const hits = hitsOfDice(5);
    const all = Array.from({ length: 50 }, () =>
      JSON.stringify(planKnocks(hits, set, Math.random)),
    );
    expect(new Set(all).size).toBe(50);
  });

  test('is silent again when the dice lie still, with the length of every knock', () => {
    for (const rollMs of LENGTHS) {
      const knocks = planned(set, 5, rollMs).flat();
      const ends = knocks.map(({ at, speed }) => at + KNOCK_MS / speed);
      expect(Math.min(...knocks.map(({ at }) => at))).toBeGreaterThanOrEqual(0);
      expect(Math.max(...ends)).toBeLessThanOrEqual(rollMs);
      // Sound and dice end together, so it is not silent long before that either.
      expect(Math.max(...ends)).toBeGreaterThan(rollMs - 120);
    }
  });

  test('is never too loud for the speaker, and with more dice louder', () => {
    const sound = samples(set);
    // Few, because every sample is worked out. Above 1 the speaker would cut it off.
    const sums = (count: number, rollMs: number) =>
      planned(set, count, rollMs, 10).map((knocks) => mix(knocks, sound, rollMs));
    for (const rollMs of LENGTHS) {
      for (const each of sums(5, rollMs)) {
        expect(each.reduce((top, now) => Math.max(top, Math.abs(now)), 0)).toBeLessThanOrEqual(1);
      }
    }
    const power = (count: number) =>
      sums(count, THROW_MS).reduce(
        (sum, each) => each.reduce((total, now) => total + now ** 2, sum),
        0,
      );
    expect(power(5)).toBeGreaterThan(power(1) * 2);
  });

  test('has one knock in each part, which starts at once and ends in silence', () => {
    const sound = samples(set);
    const slot = (KNOCK_MS * RATE) / 1000;
    expect(sound).toHaveLength(KNOCKS * slot);
    for (let knock = 0; knock < KNOCKS; knock++) {
      const part = [...sound.slice(knock * slot, (knock + 1) * slot)].map(Math.abs);
      const peak = Math.max(...part);
      expect(peak).toBeGreaterThan(0.1);
      expect(part.findIndex((each) => each > peak / 4)).toBeLessThan(0.008 * RATE);
      expect(part.at(-1)).toBeLessThan(0.002);
    }
  });
});

test('only the leather cup rattles before the first landing, and not when dice are put down', () => {
  const hits = hitsOfDice(3);
  const first = Math.min(...hits.map(({ at }) => at));
  for (const set of SETS) {
    const early = planKnocks(hits, set, Math.random).filter(({ at }) => at < first);
    expect(early.length > 0).toBe(set === 'leather');
    expect(planKnocks(putDown(Math.random, 3), set, Math.random)).toHaveLength(3);
    expect(planKnocks([], set, Math.random)).toEqual([]);
  }
});

test('the recordings are small, and in a form that every browser plays', () => {
  for (const set of RECORDED) {
    const file = readFileSync(pathOf(set));
    expect(file.toString('latin1', 0, 4) + file.toString('latin1', 8, 16)).toBe('RIFFWAVEfmt ');
    expect([20, 22, 34].map((at) => file.readUInt16LE(at))).toEqual([1, 1, 16]);
    expect(file.readUInt32LE(24)).toBe(RATE);
  }
  const size = RECORDED.reduce((sum, set) => sum + statSync(pathOf(set)).size, 0);
  expect(size).toBeLessThan(200_000);
});

test('the hits of a throw are those of its dice, so a held die is not heard', () => {
  const move = planMove(Math.random, 1);
  expect(planKnocks(move.hits, 'wood', Math.random)).toHaveLength(3);
});
