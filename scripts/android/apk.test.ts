import { expect, test } from 'vitest';
import { type Apk, problemsOf, readManifest } from './apk.ts';
import { expectApk } from './make-release.ts';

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
const EVERYTHING = [
  'root',
  'file',
  'database',
  'sharedpref',
  'external',
  'device_root',
  'device_file',
  'device_database',
  'device_sharedpref',
];
/** The rules for copies, without the domains in `but`. */
const copies = (kinds: readonly string[], ...but: string[]) =>
  readManifest(
    kinds
      .flatMap((kind) => [
        element(kind, {}),
        ...EVERYTHING.filter((domain) => !but.includes(domain)).map((domain) =>
          element('exclude', { domain: text(domain), path: text('.') }),
        ),
      ])
      .join('\n'),
  );
const good: Apk = {
  id: ID,
  name: 'Dice',
  versionCode: 2001003,
  signers: [],
  manifest: readManifest(
    [
      permission('android.permission.INTERNET'),
      permission('android.permission.REQUEST_INSTALL_PACKAGES'),
      permission('android.permission.VIBRATE'),
      permission(`${ID}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`),
      element('application', { allowBackup: 'false', usesCleartextTraffic: 'false' }),
      element('activity', {
        name: text('app.dice.MainActivity'),
        exported: 'true',
        screenOrientation: '1',
      }),
      activity('app.dice.Inside', false),
      element('receiver', {
        name: text('androidx.profileinstaller.ProfileInstallReceiver'),
        permission: text('android.permission.DUMP'),
        exported: 'true',
      }),
    ].join('\n'),
  ),
  copies: copies(['cloud-backup', 'device-transfer']),
  settings: {
    server: { androidScheme: 'https', hostname: 'localhost', errorPath: 'old-webview.html' },
    android: { webContentsDebuggingEnabled: false, minWebViewVersion: 111 },
    plugins: { CapacitorCookies: { disabled: true }, CapacitorHttp: { disabled: true } },
  },
  page: `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'" />`,
  files: ['assets/public/index.html', 'assets/public/old-webview.html'],
  updateAddress: 'https://two.example.com/',
  updateKey: 'key',
  side: 4,
  lowestAndroid: 27,
};
const wanted = {
  ...{ id: ID, name: 'Dice', version: '2.1.3', signer: null },
  ...{ updateAddress: 'https://two.example.com/', updateKey: 'key', side: 4 },
};

/** The same app with another setting. */
const withSetting = (part: 'server' | 'android' | 'plugins', changed: object): Apk => ({
  ...good,
  settings: { ...good.settings, [part]: { ...good.settings[part], ...changed } },
});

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
  ['sw.js', { ...good, files: [...good.files, 'assets/public/sw.js'] }],
  ['_headers', { ...good, files: [...good.files, 'assets/public/_headers'] }],
  ['old-webview.html', { ...good, files: ['assets/public/index.html'] }],
  ['no page for when', withSetting('server', { errorPath: undefined })],
  ['WebView', withSetting('android', { minWebViewVersion: 60 })],
  ['CapacitorHttp', withSetting('plugins', { CapacitorHttp: {} })],
  ['CapacitorCookies', withSetting('plugins', { CapacitorCookies: { disabled: false } })],
  ['server.url', withSetting('server', { url: 'https://elsewhere' })],
  ['server.allowNavigation', withSetting('server', { allowNavigation: ['elsewhere'] })],
  ['server.appStartPath', withSetting('server', { appStartPath: '/other' })],
  ['cloud-backup: root', { ...good, copies: copies(['device-transfer']) }],
  ['device-transfer: root', { ...good, copies: copies(['cloud-backup']) }],
  [
    'device-transfer: database',
    { ...good, copies: copies(['cloud-backup', 'device-transfer'], 'database') },
  ],
  [
    'upright',
    {
      ...good,
      manifest: good.manifest.map((part) => ({ ...part, screenOrientation: undefined })),
    },
  ],
  ['one.two.three', { ...good, id: 'one.two.three' }],
  ['Other', { ...good, name: 'Other' }],
  ['2001002', { ...good, versionCode: 2001002 }],
  ['http://localhost', withSetting('server', { androidScheme: 'http' })],
  ['https://elsewhere', withSetting('server', { hostname: 'elsewhere' })],
  ['https://three.example.com/', { ...good, updateAddress: 'https://three.example.com/' }],
  ['another update key', { ...good, updateKey: 'other' }],
  ['side is number 3, not 4', { ...good, side: 3 }],
  ['page to get the app', { ...good, files: [...good.files, 'assets/public/get.html'] }],
  ['look inside', withSetting('android', { webContentsDebuggingEnabled: true })],
])('it says what is wrong: %s', (word, apk) => {
  expect(problemsOf(apk, wanted).join('\n')).toContain(word);
});

test('it is signed by us and by nobody else, or not yet', () => {
  const by = (signer: string | null, ...signers: string[]) =>
    problemsOf({ ...good, signers, signerKind: 'RSA' }, { ...wanted, signer });
  expect(by('abc', 'abc')).toEqual([]);
  expect(by('abc', 'def')).toEqual(['It is signed by def']);
  expect(by('abc', 'abc', 'def')).toEqual(['It is signed by abc and def']);
  expect(by('abc')).toEqual(['It is signed by nobody']);
  expect(by(null, 'def')).toEqual(['It is signed by def']);
});

test('the key that signed it is of a kind that the app can use for updates', () => {
  const by = (signerKind: string) =>
    problemsOf({ ...good, signers: ['abc'], signerKind }, { ...wanted, signer: 'abc' });
  for (const kind of ['RSA', 'EC']) expect(by(kind)).toEqual([]);
  expect(by('DSA')).toEqual(['It is signed with a DSA key, and the app knows only RSA and EC']);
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

test('an APK with a problem stops a release, and so does one with too much in it', () => {
  const size = (files: number) => `${files} files, 9 bytes uncompressed, 9 bytes compressed: 0%`;
  expect(() => expectApk(good, wanted, size(200), '.')).not.toThrow();
  expect(() => expectApk({ ...good, id: 'other' }, wanted, size(200), '.')).toThrow('The id is');
  expect(() => expectApk(good, wanted, size(201), '.')).toThrow('do not take web files');
});
