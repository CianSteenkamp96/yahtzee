import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { fingerprintOf, readSide } from './side.ts';

test('the number of the Android side was looked at after its last change', () => {
  const { written, fingerprint } = readSide();
  const help =
    'The Android side changed. Run `node scripts/android/side.ts`, see the top of that file.';
  expect(written.fingerprint, help).toBe(fingerprint);
  expect(written.side).toBeGreaterThan(0);
});

test('every change of a file, its name or its place gives another fingerprint', () => {
  const files = { 'a.java': 'one', 'b.java': 'two' };
  const of = (all: Record<string, string>) => fingerprintOf(new Map(Object.entries(all)));
  const now = of(files);
  expect(of({ 'b.java': 'two', 'a.java': 'one' })).toBe(now);
  const changed: Record<string, string>[] = [
    { ...files, 'a.java': 'One' },
    { 'a.java': 'one', 'c.java': 'two' },
    { ...files, 'c.java': '' },
    { 'a.java': 'two', 'b.java': 'one' },
  ];
  for (const other of changed) expect(of(other)).not.toBe(now);
});

test('only our own code and settings count, and both parts of Capacitor', () => {
  // As Android Studio makes it, with a place on that computer.
  const own = new URL('../../android/local.properties', import.meta.url);
  const isThere = existsSync(own);
  if (!isThere) writeFileSync(own, 'sdk.dir=/somewhere\n');
  try {
    const { names } = readSide();
    expect(names).toContain('@capacitor/core');
    expect(names).toContain('@capacitor/android');
    expect(names).toContain('android/app/src/main/AndroidManifest.xml');
    const strange =
      /local\.properties|\/build\/|src\/(test|trial)\/|side\.json|verification-metadata/;
    expect(names.filter((name) => strange.test(name))).toEqual([]);
  } finally {
    if (!isThere) rmSync(own);
  }
});
