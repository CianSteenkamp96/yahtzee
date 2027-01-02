import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { problemsOf, readApk, wantedIn } from '../../scripts/android/apk.ts';
import { later, TRIALS } from '../../scripts/android/trials.ts';

/** The check before a release, with real apps that must never go out. */

const BUILT = 'android/app/build/outputs/apk';
const ours = wantedIn('.');
const { id } = ours;
const keyOf = (name: string) =>
  new X509Certificate(readFileSync(join(TRIALS, `${name}.pem`))).fingerprint256
    .replaceAll(':', '')
    .toLowerCase();
const wanted = {
  ...ours,
  ...{ id: `${id}.trial`, version: later(5), signer: keyOf('app') },
  updateAddress: 'https://127.0.0.1:8443/',
  updateKey: readFileSync(join(TRIALS, 'update.pub'), 'utf8'),
};
/** All that is wrong with an app for the tests is that a test can look inside. */
const LOOK_INSIDE = 'Others can look inside the page';

const problems = (path: string, other: Partial<typeof wanted> = {}) =>
  problemsOf(readApk(path), { ...wanted, ...other });
const newer = join(TRIALS, 'newer/app-trial.apk');

test('an app of ours is fine, apart from what the tests need', () => {
  expect(problems(newer)).toEqual([LOOK_INSIDE]);
});

test('another key, another id, a lower version and debugging are refused', () => {
  expect(problems(join(TRIALS, 'newer/other-key.apk'))).toEqual([
    `It is signed by ${keyOf('other')}`,
    LOOK_INSIDE,
  ]);
  expect(problems(newer, { id })).toContain(`The id is ${id}.trial, not ${id}`);
  const old = problems(`${BUILT}/trial/app-trial.apk`);
  expect(old.join()).toMatch(/The version code is \d+, not \d+/);
  expect(problems(`${BUILT}/debug/app-debug.apk`)).toContain('It is debuggable');
});
