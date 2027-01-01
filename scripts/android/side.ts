/**
 * The number of the Android side. Web files go to a phone only when its Android side can carry them, see decision 0015.
 * After a change of the Android side:
 *   node scripts/android/side.ts          every phone gets a new APK
 *   node scripts/android/side.ts --same   the page does not notice the change, so phones may keep what they have
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Side = { readonly side: number; readonly fingerprint: string };

const ROOT = join(import.meta.dirname, '../..');
const FILE = join(ROOT, 'android/side.json');
/** What only a test uses, and the list of hashes, which also changes for the tools. */
const LEFT_OUT =
  /^android\/(app\/src\/(test|trial)\/|side\.json$|gradle\/verification-metadata\.xml$)/;

/** One line for all of the code and settings of the Android side. */
export function fingerprintOf(files: ReadonlyMap<string, string | Buffer>): string {
  const all = createHash('sha256');
  for (const [name, content] of [...files].sort(([one], [other]) => (one < other ? -1 : 1))) {
    all.update(`${name} ${createHash('sha256').update(content).digest('hex')}\n`);
  }
  return all.digest('hex');
}

/** What is written down, and what the fingerprint is now. */
export function readSide(): { written: Side; fingerprint: string; names: string[] } {
  // Git knows what is ours, and leaves out what is made or belongs to one computer.
  const list = ['ls-files', '-z', '--cached', '--others', '--exclude-standard', 'android'];
  const names = execFileSync('git', list, { cwd: ROOT, encoding: 'utf8' }).split('\0');
  const files = new Map<string, string | Buffer>();
  for (const name of names) {
    const path = join(ROOT, name);
    if (name && !LEFT_OUT.test(name) && existsSync(path)) files.set(name, readFileSync(path));
  }
  const { dependencies } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  for (const name of ['@capacitor/android', '@capacitor/core']) files.set(name, dependencies[name]);
  return {
    written: JSON.parse(readFileSync(FILE, 'utf8')),
    fingerprint: fingerprintOf(files),
    names: [...files.keys()],
  };
}

if (import.meta.main) {
  const { written, fingerprint } = readSide();
  const isSame = process.argv.includes('--same') || written.fingerprint === fingerprint;
  const side = written.side + (isSame ? 0 : 1);
  writeFileSync(FILE, `${JSON.stringify({ side, fingerprint }, null, 2)}\n`);
  console.log(`The Android side is number ${side}.`);
}
