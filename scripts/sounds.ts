/**
 * Makes the recorded sets of dice sounds: node scripts/sounds.ts <folder for the downloads>
 *
 * Keep that folder outside this repo. What is missing there is downloaded, and every file must be the
 * one that we chose from. To use other moments, change `scripts/sounds/cuts.ts` and run it again.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { KNOCK_MS, RATE } from '../src/ui/sounds/sets.ts';
import { CUTS, type Cut, SOURCES } from './sounds/cuts.ts';
import { decode } from './sounds/decode.ts';

const PEAK = 0.95;
/** A short start, so that a cut does not click, and a longer end. */
const START_MS = 1;
const END_MS = 15;
/**
 * A knock starts with a peak of about a millisecond, 15 times as high as the rest. That would leave no
 * room to make the rest loud enough for a phone. So what is higher than this many times the average is
 * pressed together.
 */
const ROOM = 4;

const samplesIn = (ms: number) => Math.round((ms * RATE) / 1000);

async function fetched(url: string): Promise<Uint8Array> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} gives ${answer.status}`);
  return new Uint8Array(await answer.arrayBuffer());
}

async function download(folder: string, name: string, source: { file: string; sha256: string }) {
  const path = join(folder, `${name}${source.file.slice(-4)}`);
  const isHere = existsSync(path);
  const file = isHere ? readFileSync(path) : await fetched(source.file);
  if (createHash('sha256').update(file).digest('hex') !== source.sha256) {
    const from = isHere ? path : source.file;
    throw new Error(`${from} is another file than the one we chose from`);
  }
  if (!isHere) writeFileSync(path, file);
  return file;
}

/** One knock, faded at both ends. Each has the same energy, so none stands out. */
function cut(from: Float32Array, [, at, ms]: Cut): Float32Array {
  const start = Math.round(at * RATE);
  const length = samplesIn(ms);
  const knock = from.slice(start, start + length).map((sample, index) => {
    const fadeIn = Math.min(1, index / samplesIn(START_MS));
    const fadeOut = Math.min(1, (length - index) / samplesIn(END_MS));
    return sample * fadeIn * fadeOut ** 2;
  });
  const highest = ROOM * averageOf(knock);
  return level(knock.map((sample) => highest * Math.tanh(sample / highest)));
}

const averageOf = (knock: Float32Array) =>
  Math.sqrt(knock.reduce((sum, sample) => sum + sample ** 2, 0) / knock.length);
const level = (knock: Float32Array) => {
  const energy = averageOf(knock) * Math.sqrt(knock.length);
  return knock.map((sample) => sample / energy);
};

/** 16 bits, one channel: every browser plays it, and the app needs no more than its 44 bytes skipped. */
function wav(knocks: readonly Float32Array[]): Buffer {
  const loudest = Math.max(...knocks.flatMap((knock) => [...knock].map(Math.abs)));
  const slot = samplesIn(KNOCK_MS);
  const size = knocks.length * slot * 2;
  const file = Buffer.alloc(44 + size);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + size, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(RATE, 24);
  file.writeUInt32LE(RATE * 2, 28);
  file.writeUInt16LE(2, 32);
  file.writeUInt16LE(16, 34);
  file.write('data', 36);
  file.writeUInt32LE(size, 40);
  knocks.forEach((knock, place) => {
    knock.forEach((sample, index) => {
      const value = Math.round((sample / loudest) * PEAK * 32767);
      file.writeInt16LE(value, 44 + (place * slot + index) * 2);
    });
  });
  return file;
}

const folder = process.argv[2];
if (!folder) throw new Error('Say where the downloads go: node scripts/sounds.ts <folder>');
const names = Object.keys(SOURCES) as (keyof typeof SOURCES)[];
const files = [];
for (const name of names) files.push(await download(folder, name, SOURCES[name]));
const decoded = await decode(files);
const samples = new Map(names.map((name, index) => [name, decoded[index] as Float32Array]));
for (const [set, cuts] of Object.entries(CUTS)) {
  const knocks = cuts.map((each) => cut(samples.get(each[0]) as Float32Array, each));
  const path = resolve(import.meta.dirname, `../src/ui/sounds/${set}.wav`);
  writeFileSync(path, wav(knocks));
  console.log(path);
}
