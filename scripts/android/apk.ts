/**
 * Looks at a finished APK: is it our app, and can it do no more than it should?
 *   node scripts/android/apk.ts android/app/build/outputs/apk/release/app-release-unsigned.apk
 * After signing, give the SHA-256 of our certificate as well.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { APP_NAME } from '../../src/ui/app-name.ts';
import { codeOf } from './latest.ts';
import { valuesIn } from './values.ts';

/** All it may ask. The last one is for messages inside the app, and only the app itself can have it. */
const PERMISSIONS = (id: string) => [
  'android.permission.INTERNET',
  'android.permission.REQUEST_INSTALL_PACKAGES',
  'android.permission.VIBRATE',
  `${id}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`,
];
/** What other apps can reach. The second comes with AndroidX, and only a developer's cable may use it. */
const OPEN = [
  'app.dice.MainActivity',
  'androidx.profileinstaller.ProfileInstallReceiver for android.permission.DUMP',
];

/** What Vite builds for, see `build.target` there. */
const LOWEST_WEBVIEW = 111;
/** Every place where an app can keep something. None of it may be copied to another phone or to a server. */
const PLACES = ['root', 'file', 'database', 'sharedpref'].flatMap((place) => [
  place,
  `device_${place}`,
]);

type Part = Readonly<Record<string, string | undefined>> & { readonly kind: string };
export type Apk = {
  readonly id: string;
  readonly name: string;
  readonly versionCode: number;
  /** The SHA-256 of each certificate that signed it. None before signing. */
  readonly signers: readonly string[];
  /** Such as `RSA`. */
  readonly signerKind?: string;
  /** Where it looks for a new version, and the public half of the key for those. */
  readonly updateAddress: string;
  readonly updateKey: string;
  /** Of its Android side, see `android/side.json`. */
  readonly side: number;
  /** The lowest Android that can have it. */
  readonly lowestAndroid: number;
  readonly manifest: readonly Part[];
  /** What Android may copy, from `dataExtractionRules`. */
  readonly copies: readonly Part[];
  /** Of Capacitor. */
  readonly settings: {
    readonly server: {
      readonly androidScheme: string;
      readonly hostname: string;
      readonly errorPath?: string;
      readonly url?: string;
      readonly allowNavigation?: readonly string[];
      readonly appStartPath?: string;
    };
    readonly android: {
      readonly webContentsDebuggingEnabled: boolean;
      readonly minWebViewVersion?: number;
    };
    readonly plugins: Readonly<Record<string, { readonly disabled?: boolean }>>;
  };
  /** The HTML that the app opens. */
  readonly page: string;
  readonly files: readonly string[];
};
export type Wanted = {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  /** The SHA-256 of our certificate, or `null` for an app that still has to be signed. */
  readonly signer: string | null;
  readonly updateAddress: string;
  readonly updateKey: string;
  readonly side: number;
};

/** Every part of a manifest with what it says, from `aapt2 dump xmltree`. */
export function readManifest(tree: string): Part[] {
  const parts: Record<string, string>[] = [];
  for (const line of tree.split('\n')) {
    const kind = line.match(/^\s*E: (\S+)/)?.[1];
    if (kind) parts.push({ kind });
    const [, key, value = ''] = line.match(/^\s*A: (?:\S*:)?(\w+)(?:\(0x\w+\))?=(.*)$/) ?? [];
    const last = parts.at(-1);
    if (key && last) last[key] = value.match(/^"(.*?)"/)?.[1] ?? value;
  }
  return parts as Part[];
}

/** Every sentence is something that must not be so. */
export function problemsOf(apk: Apk, wanted: Wanted): string[] {
  const { manifest, settings } = apk;
  const problems: string[] = [];
  const check = (isGood: boolean, problem: string) => void (isGood || problems.push(problem));
  const same = (what: string, found: readonly string[], allowed: readonly string[]) => {
    for (const one of found)
      check(allowed.includes(one), `${what} that it should not have: ${one}`);
    for (const one of allowed) check(found.includes(one), `${what} that is missing: ${one}`);
  };

  check(apk.id === wanted.id, `The id is ${apk.id}, not ${wanted.id}`);
  check(apk.name === wanted.name, `The name is ${apk.name}, not ${wanted.name}`);
  const code = codeOf(wanted.version);
  check(apk.versionCode === code, `The version code is ${apk.versionCode}, not ${code}`);

  const signers = apk.signers.join(' and ') || 'nobody';
  check(signers === (wanted.signer ?? 'nobody'), `It is signed by ${signers}`);
  const kind = apk.signerKind;
  const isKnown = apk.signers.length === 0 || kind === 'RSA' || kind === 'EC';
  check(isKnown, `It is signed with a ${kind} key, and the app knows only RSA and EC`);

  const { updateAddress } = apk;
  const isAddress = updateAddress === wanted.updateAddress;
  check(isAddress, `It looks for updates at ${updateAddress}, not ${wanted.updateAddress}`);
  check(apk.updateKey === wanted.updateKey, 'It has another update key');
  check(apk.side === wanted.side, `Its side is number ${apk.side}, not ${wanted.side}`);

  const asked = manifest.filter(({ kind }) => kind.startsWith('uses-permission'));
  same(
    'A permission',
    asked.map(({ name }) => `${name}`),
    PERMISSIONS(apk.id),
  );
  const open = manifest.filter(({ exported }) => exported === 'true');
  same(
    'A part open to other apps',
    open.map(({ name, permission }) => `${name}${permission ? ` for ${permission}` : ''}`),
    OPEN,
  );
  for (const app of manifest.filter(({ kind }) => kind === 'application')) {
    check(app.debuggable !== 'true', 'It is debuggable');
    check(app.allowBackup === 'false', 'allowBackup is not off');
    check(app.usesCleartextTraffic !== 'true', 'usesCleartextTraffic is on');
  }

  for (const kind of ['cloud-backup', 'device-transfer']) {
    const from = apk.copies.findIndex((part) => part.kind === kind) + 1;
    const next = apk.copies.findIndex(({ kind }, index) => index >= from && kind !== 'exclude');
    const rules = from === 0 ? [] : apk.copies.slice(from, next === -1 ? undefined : next);
    for (const place of [...PLACES, 'external']) {
      const isLeftOut = rules.some(({ domain, path }) => domain === place && path === '.');
      check(isLeftOut, `Android may copy from the phone, with ${kind}: ${place}`);
    }
  }
  // 1 is `portrait`.
  const main = manifest.find(({ name }) => name === OPEN[0]);
  check(main?.screenOrientation === '1', 'It does not stay upright');

  // All games are kept under this address. Another one would begin without them.
  const { androidScheme, hostname } = settings.server;
  const address = `${androidScheme}://${hostname}`;
  check(address === 'https://localhost', `The page is at ${address}`);
  for (const way of ['url', 'allowNavigation', 'appStartPath'] as const) {
    check(!(way in settings.server), `server.${way} can lead to another page`);
  }
  for (const plugin of ['CapacitorCookies', 'CapacitorHttp']) {
    const isOff = settings.plugins[plugin]?.disabled === true;
    check(isOff, `${plugin} is on, and does not obey the Content-Security-Policy`);
  }
  const { errorPath } = settings.server;
  check(Boolean(errorPath), 'There is no page for when it cannot open');
  check(apk.files.includes(`assets/public/${errorPath}`), `${errorPath} is missing`);
  const lowest = settings.android.minWebViewVersion;
  check(lowest === LOWEST_WEBVIEW, `The lowest WebView is ${lowest}, not ${LOWEST_WEBVIEW}`);
  check(!settings.android.webContentsDebuggingEnabled, 'Others can look inside the page');
  const isSafe = /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; /.test(
    apk.page,
  );
  check(isSafe, 'The page has no Content-Security-Policy');
  for (const file of ['sw.js', '_headers']) {
    check(!apk.files.includes(`assets/public/${file}`), `${file} is only for the web`);
  }
  const hasGet = apk.files.some((file) => /^assets\/public\/(get\.html|assets\/get-)/.test(file));
  check(!hasGet, 'The page to get the app is only for the web');
  return problems;
}

/** `image` is the one of the container with the tools of Android. */
export function readApk(path: string, image = 'yahtzee-android-build'): Apk {
  const tool = (...words: string[]) =>
    execFileSync(
      'docker',
      [
        'run',
        '--rm',
        '--network=none',
        '--volume',
        `${dirname(resolve(path))}:/apk:ro`,
        image,
        ...words,
      ],
      { encoding: 'utf8' },
    );
  const file = `/apk/${basename(path)}`;
  const manifest = readManifest(
    tool('aapt2', 'dump', 'xmltree', '--file', 'AndroidManifest.xml', file),
  );
  const rules = manifest.find(({ kind }) => kind === 'application')?.dataExtractionRules;
  // Such as `@0x7f100001`. The file has another name in the finished app.
  const resources = tool('aapt2', 'dump', 'resources', file);
  const resource = (name: string) =>
    resources.match(new RegExp(` ${name}\\n\\s+\\(\\) "?([^"\\n]*)"?\\n`))?.[1] ?? '';
  const rulesFile = resources
    .split(`resource ${rules?.slice(1)} `)[1]
    ?.match(/\(file\) (\S+)/)?.[1];
  const badging = tool('aapt2', 'dump', 'badging', file);
  const [, id = '', code] = badging.match(/^package: name='([^']*)' versionCode='(\d+)'/) ?? [];
  return {
    id,
    ...signersIn(tool, file),
    updateAddress: resource('string/update_address'),
    updateKey: resource('string/update_key'),
    side: Number(resource('integer/side')),
    lowestAndroid: Number(badging.match(/^minSdkVersion:'(\d+)'/m)?.[1]),
    name: badging.match(/^application-label:'(.*)'$/m)?.[1] ?? '',
    versionCode: Number(code),
    manifest,
    copies: rulesFile
      ? readManifest(tool('aapt2', 'dump', 'xmltree', '--file', rulesFile, file))
      : [],
    settings: JSON.parse(tool('unzip', '-p', file, 'assets/capacitor.config.json')),
    page: tool('unzip', '-p', file, 'assets/public/index.html'),
    files: tool('unzip', '-Z1', file).split('\n'),
  };
}

/** An APK without a good signature has no signers. */
function signersIn(
  tool: (...words: string[]) => string,
  file: string,
): Pick<Apk, 'signers' | 'signerKind'> {
  try {
    const said = tool('apksigner', 'verify', '--print-certs', '-v', file);
    const certificates = [...said.matchAll(/certificate SHA-256 digest: (\w+)/g)];
    return {
      signers: certificates.map(([, hash]) => `${hash}`),
      signerKind: said.match(/key algorithm: (\w+)/)?.[1] ?? '',
    };
  } catch {
    return { signers: [] };
  }
}

/** What an app of ours has to be, by the files in `root`. */
export function wantedIn(root: string): Wanted {
  const json = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf8'));
  const { id, updateAddress, updateKey } = valuesIn(root);
  return {
    ...{ id, updateAddress, updateKey, name: APP_NAME, signer: null },
    version: json('package.json').version,
    side: json('android/side.json').side,
  };
}

if (import.meta.main) {
  const wanted = { ...wantedIn('.'), signer: process.argv[3] ?? null };
  const problems = problemsOf(readApk(process.argv[2] ?? ''), wanted);
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
  console.log('This APK is as it should be.');
}
