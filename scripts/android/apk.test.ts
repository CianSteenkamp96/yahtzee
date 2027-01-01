import { expect, test } from 'vitest';
import { type Apk, problemsOf, readManifest } from './apk.ts';

/** What `aapt2 dump xmltree` prints, without most of its addresses. */
const element = (name: string, attributes: Record<string, string>) =>
  `  E: ${name} (line=1)\n${Object.entries(attributes)
    .map(
      ([key, value]) => `    A: http://schemas.android.com/apk/res/android:${key}(0x01)=${value}`,
    )
    .join('\n')}`;
const text = (value: string) => `"${value}" (Raw: "${value}")`;

const permission = (name: string) => element('uses-permission', { name: text(name) });
const activity = (name: string, exported: boolean) =>
  element('activity', { name: text(name), exported: `${exported}` });

const ID = 'one.two.test';
const good: Apk = {
  id: ID,
  name: 'Dice',
  versionCode: 2001003,
  manifest: readManifest(
    [
      permission('android.permission.VIBRATE'),
      permission(`${ID}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`),
      element('application', { allowBackup: 'false', usesCleartextTraffic: 'false' }),
      activity('app.dice.MainActivity', true),
      activity('app.dice.Inside', false),
      element('receiver', {
        name: text('androidx.profileinstaller.ProfileInstallReceiver'),
        permission: text('android.permission.DUMP'),
        exported: 'true',
      }),
    ].join('\n'),
  ),
  settings: {
    server: { androidScheme: 'https', hostname: 'localhost' },
    android: { webContentsDebuggingEnabled: false },
  },
  page: `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'" />`,
  files: ['AndroidManifest.xml', 'assets/public/index.html'],
};
const wanted = { id: ID, name: 'Dice', version: '2.1.3' };

/** The same app with something more in its manifest. */
const plus = (...more: string[]): Apk => ({
  ...good,
  manifest: [...good.manifest, ...readManifest(more.join('\n'))],
});

test('an app as it should be has no problems', () => {
  expect(problemsOf(good, wanted)).toEqual([]);
});

test.each<[string, Apk]>([
  ['android.permission.CAMERA', plus(permission('android.permission.CAMERA'))],
  [
    'android.permission.DUMP',
    plus(element('uses-permission-sdk-23', { name: text('android.permission.DUMP') })),
  ],
  ['app.dice.Second', plus(activity('app.dice.Second', true))],
  ['app.dice.Files', plus(element('provider', { name: text('app.dice.Files'), exported: 'true' }))],
  ['debuggable', plus(element('application', { debuggable: 'true', allowBackup: 'false' }))],
  ['allowBackup', plus(element('application', { allowBackup: 'true' }))],
  ['usesCleartextTraffic', plus(element('application', { usesCleartextTraffic: 'true' }))],
  ['no Content-Security-Policy', { ...good, page: '<head>' }],
  ['sw.js', { ...good, files: ['assets/public/sw.js'] }],
  ['_headers', { ...good, files: ['assets/public/_headers'] }],
  ['one.two.three', { ...good, id: 'one.two.three' }],
  ['Other', { ...good, name: 'Other' }],
  ['2001002', { ...good, versionCode: 2001002 }],
  [
    'http://localhost',
    {
      ...good,
      settings: { ...good.settings, server: { ...good.settings.server, androidScheme: 'http' } },
    },
  ],
  [
    'https://elsewhere',
    {
      ...good,
      settings: { ...good.settings, server: { ...good.settings.server, hostname: 'elsewhere' } },
    },
  ],
  [
    'look inside',
    { ...good, settings: { ...good.settings, android: { webContentsDebuggingEnabled: true } } },
  ],
])('it says what is wrong: %s', (word, apk) => {
  expect(problemsOf(apk, wanted).join('\n')).toContain(word);
});

test('a permission that the app needs and does not ask is a problem too', () => {
  const without = good.manifest.filter(({ name }) => !name?.includes('VIBRATE'));
  expect(problemsOf({ ...good, manifest: without }, wanted).join()).toContain('VIBRATE');
});

test('a receiver that loses its lock is a problem', () => {
  const open = good.manifest.map((part) => ({ ...part, permission: undefined }));
  expect(problemsOf({ ...good, manifest: open }, wanted).join()).toContain(
    'ProfileInstallReceiver',
  );
});
