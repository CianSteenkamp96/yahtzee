/** `latest`, the signed list with the newest version, as decision 0015 says. `Latest.java` reads it in the app. */
import { createHash, verify } from 'node:crypto';
import { publicKeyOf } from './values.ts';

/** A file on the site. */
type Item = { readonly name: string; readonly size: number; readonly hash: string };
export type List = {
  readonly version: string;
  /** The number of the Android side that the web files need. */
  readonly side: number;
  /** The lowest Android for the APK. */
  readonly android: number;
  /** The version before it. `null` for the first. */
  readonly before: string | null;
  readonly web: Item;
  readonly apk: Item;
};

export const hashOf = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
export const itemOf = (name: string, bytes: Uint8Array): Item => ({
  name,
  size: bytes.length,
  hash: hashOf(bytes),
});

/** What gets signed. `commit` is for us: the app skips what it does not know. */
export function linesOf(list: List, id: string, commit: string): string {
  const item = ({ name, size, hash }: Item) => `${name} ${size} ${hash}`;
  return [
    `app=${id}`,
    `version=${list.version}`,
    `side=${list.side}`,
    `android=${list.android}`,
    `web=${item(list.web)}`,
    `apk=${item(list.apk)}`,
    `commit=${commit}`,
    ...(list.before ? [`before=${list.before}`] : []),
    '',
  ].join('\n');
}

/** Reads nothing before the signature is right. Only the update key counts here. */
export function readList(file: Buffer, id: string, updateKey: string): List {
  const end = file.indexOf('\n');
  const signed = file.subarray(end + 1);
  const signature = Buffer.from(file.subarray(0, Math.max(end, 0)).toString('latin1'), 'base64');
  if (
    end < 0 ||
    file.length > 4096 ||
    !verify('sha256', signed, publicKeyOf(updateKey), signature)
  ) {
    throw new Error('`latest` is not signed with our update key');
  }
  const lines = new Map(
    signed
      .toString('latin1')
      .split('\n')
      .map((line) => [line.split('=', 1)[0], line.slice(line.indexOf('=') + 1)]),
  );
  const of = (name: string, form: RegExp) => {
    const value = lines.get(name) ?? '';
    if (!form.test(value)) throw new Error(`\`latest\` has a strange ${name}`);
    return value;
  };
  if (lines.get('app') !== id)
    throw new Error(`\`latest\` is for another app: ${lines.get('app')}`);
  const item = (name: string): Item => {
    const [file = '', size, hash = ''] = of(name, /^[a-z0-9][a-z0-9.-]* \d+ [0-9a-f]{64}$/).split(
      ' ',
    );
    return { name: file, size: Number(size), hash };
  };
  return {
    version: of('version', VERSION),
    side: Number(of('side', /^\d+$/)),
    android: Number(of('android', /^\d+$/)),
    before: lines.has('before') ? of('before', VERSION) : null,
    web: item('web'),
    apk: item('apk'),
  };
}

const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
/** `2.1.3` is 2001003, as in `android/app/build.gradle`. */
export const codeOf = (version: string) =>
  version.split('.').reduce((code, part) => code * 1000 + Number(part), 0);

/** `2.1.3` is followed by one of these, and by nothing else. */
export function stepsAfter(version: string): string[] {
  const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
  const steps = [
    [major, minor, patch + 1],
    [major, minor + 1, 0],
    [major + 1, 0, 0],
  ];
  return steps.filter((step) => step.every((part) => part <= 999)).map((step) => step.join('.'));
}

/**
 * What is wrong with this version as the next one, or `null`. `used` are all that may ever have been online. A number that was online
 * for a moment is used up, because some phones have it.
 */
export function stepProblem(version: string, used: readonly string[]): string | null {
  if (!VERSION.test(version)) return `Not a version: ${version}`;
  const highest = [...used].sort((one, other) => codeOf(other) - codeOf(one))[0];
  if (!highest) return null;
  const steps = stepsAfter(highest);
  if (steps.includes(version)) return null;
  return `After ${highest} comes ${steps.join(' or ')}, not ${version}. Change \`version\` in package.json in a pull request`;
}
