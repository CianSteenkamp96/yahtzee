import { expect, test } from '@playwright/test';
import { later } from '../../scripts/android/trials.ts';
import * as phone from './phone.ts';
import * as site from './site.ts';

/**
 * Searching, checking and installing on an old Android, for after a change in `android/app/src/main/java/app/dice/updates/`:
 *   scripts/android/phone.sh 26 && npm run test:android -- older.spec
 * The WebView in those phones is too old for our page, so here the test says what the page would say. Real phones get new ones.
 */
test.skip(() => phone.android() >= 30, 'The other tests do this on a newer Android');

const APK = 'android/app/build/outputs/apk/trial/app-trial.apk';

test('an old Android refuses an APK with another key, and installs ours on top', async () => {
  test.setTimeout(420_000);
  await phone.isOn();
  await site.openSite();
  const id = phone.install(APK);
  const waiting = () => phone.filesOf(id).filter((name) => name.endsWith('.apk'));
  phone.start(id);
  await expect.poll(() => phone.hasPage(id)).toBe(true);

  site.publish({ more: 5, apk: 'newer/other-key.apk' });
  site.asked();
  await phone.tellJava('search');
  await expect.poll(phone.warnings).toContain('Another key');
  expect(site.asked()).toEqual(['latest', 'apk']);
  expect(waiting()).toEqual([]);

  site.publish({ more: 5, apk: 'newer/app-trial.apk' });
  await phone.tellJava('search');
  await expect.poll(waiting).toHaveLength(1);
  phone.allowInstalling(id);
  for (const answer of ['Cancel', /^(Install|Update)$/i]) {
    await phone.tellJava('useNext');
    await phone.tap(answer);
  }
  const [major = 0, minor = 0, patch = 0] = later(5).split('.').map(Number);
  await expect
    .poll(() => phone.versionCode(id), { timeout: 60_000 })
    .toBe(major * 1_000_000 + minor * 1000 + patch);
  phone.start(id);
  await expect.poll(waiting).toEqual([]);
});
