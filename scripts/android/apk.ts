/**
 * Looks at a finished APK: is it our app, and can it do no more than it should?
 *   node scripts/android/apk.ts android/app/build/outputs/apk/release/app-release-unsigned.apk
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { APP_NAME } from '../../src/ui/app-name.ts';

/** All it may ask. The last one is for messages inside the app, and only the app itself can have it. */
const PERMISSIONS = (id: string) => [
  'android.permission.VIBRATE',
  `${id}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`,
];
/** What other apps can reach. The second comes with AndroidX, and only a developer's cable may use it. */
const OPEN = [
  'app.dice.MainActivity',
  'androidx.profileinstaller.ProfileInstallReceiver for android.permission.DUMP',
];

type Part = Readonly<Record<string, string | undefined>> & { readonly kind: string };
export type Apk = {
  readonly id: string;
  readonly name: string;
  readonly versionCode: number;
  readonly manifest: readonly Part[];
  /** Of Capacitor. */
  readonly settings: {
    readonly server: { readonly androidScheme: string; readonly hostname: string };
    readonly android: { readonly webContentsDebuggingEnabled: boolean };
  };
  /** The HTML that the app opens. */
  readonly page: string;
  readonly files: readonly string[];
};
export type Wanted = { readonly id: string; readonly name: string; readonly version: string };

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

/** `2.1.3` is 2001003, as in `android/app/build.gradle`. */
const codeOf = (version: string) =>
  version.split('.').reduce((code, part) => code * 1000 + Number(part), 0);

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

  // All games are kept under this address. Another one would begin without them.
  const { androidScheme, hostname } = settings.server;
  const address = `${androidScheme}://${hostname}`;
  check(address === 'https://localhost', `The page is at ${address}`);
  check(!settings.android.webContentsDebuggingEnabled, 'Others can look inside the page');
  const isSafe = /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; /.test(
    apk.page,
  );
  check(isSafe, 'The page has no Content-Security-Policy');
  for (const file of ['sw.js', '_headers']) {
    check(!apk.files.includes(`assets/public/${file}`), `${file} is only for the web`);
  }
  return problems;
}

function readApk(path: string): Apk {
  const tool = (...words: string[]) =>
    execFileSync(
      'docker',
      [
        'run',
        '--rm',
        '--network=none',
        '--volume',
        `${dirname(resolve(path))}:/apk:ro`,
        'yahtzee-android-build',
        ...words,
      ],
      { encoding: 'utf8' },
    );
  const file = `/apk/${basename(path)}`;
  const badging = tool('aapt2', 'dump', 'badging', file);
  const [, id = '', code] = badging.match(/^package: name='([^']*)' versionCode='(\d+)'/) ?? [];
  return {
    id,
    name: badging.match(/^application-label:'(.*)'$/m)?.[1] ?? '',
    versionCode: Number(code),
    manifest: readManifest(tool('aapt2', 'dump', 'xmltree', '--file', 'AndroidManifest.xml', file)),
    settings: JSON.parse(tool('unzip', '-p', file, 'assets/capacitor.config.json')),
    page: tool('unzip', '-p', file, 'assets/public/index.html'),
    files: tool('unzip', '-Z1', file).split('\n'),
  };
}

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

if (import.meta.main) {
  const problems = problemsOf(readApk(process.argv[2] ?? ''), {
    id: read('android/gradle.properties').match(/^appId=(.*)$/m)?.[1] ?? '',
    name: APP_NAME,
    version: JSON.parse(read('package.json')).version,
  });
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exit(1);
  console.log('This APK is as it should be.');
}
