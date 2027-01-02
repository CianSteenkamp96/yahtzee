/**
 * Builds the Android app, and what the tests need to try updates: keys that protect nothing, a later version, and apps that
 * have to be refused. `npm run android` does this after building the page.
 */
import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { makeWeb } from './web.ts';

const ROOT = join(import.meta.dirname, '../..');
export const TRIALS = join(ROOT, 'android/build/trials');
/** Of the keys in `TRIALS`, which are only for the tests on this computer. */
export const PASSWORD = 'trial-only';
/** The phone itself, and `adb reverse` leads from there to the site. Android keeps apps away from other addresses nearby. */
const SITE = '127.0.0.1';

const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  version: string;
};
/** A later version than this one: `2.1.3` and 2 more is `2.1.5`. With less than 0 it is one long before. */
export function later(more: number): string {
  const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
  return more < 0 ? `${major - 1}.0.0` : `${major}.${minor}.${patch + more}`;
}

const run = (program: string, ...words: string[]) =>
  execFileSync(program, words, { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'] });
const gradle = (...words: string[]) => run('scripts/android/gradle.sh', ...words);
/** A tool of the container that builds the app, with `TRIALS` as its folder. */
const tool = (...words: string[]) =>
  run(
    'docker',
    'run',
    '--rm',
    '--network=none',
    `--user=${process.getuid?.()}:${process.getgid?.()}`,
    `--volume=${TRIALS}:/trials`,
    '--workdir=/trials',
    'yahtzee-android-build',
    ...words,
  );

const storeOf = (name: string, alias = 'key') => [
  ...['-keystore', `${name}.p12`, '-storepass', PASSWORD, '-alias', alias],
];
const newKey = (name: string, kind: string[]) => [
  ...['-genkeypair', '-storetype', 'PKCS12', ...kind, '-dname', `CN=${name}`],
  ...['-startdate', '-1d', '-validity', '3650'],
];
function makeKey(name: string, kind: string[]) {
  if (existsSync(join(TRIALS, `${name}.p12`))) return;
  tool('keytool', ...newKey(name, kind), ...storeOf(name));
  tool('keytool', '-exportcert', '-rfc', ...storeOf(name), '-file', `${name}.pem`);
}
/** The phone trusts a root, as with real sites. It would not look at the dates of a key that it trusts itself. */
function makeSiteKey(kind: string[]) {
  if (existsSync(join(TRIALS, 'root.pem'))) return;
  rmSync(join(TRIALS, 'site.p12'), { force: true });
  tool('keytool', ...newKey('root', kind), ...storeOf('site', 'root'), '-ext', 'BC=ca:true');
  const site = [...storeOf('site'), '-ext', `SAN=IP:${SITE}`];
  tool('keytool', ...newKey('site', kind), ...site, '-signer', 'root');
  tool('keytool', '-exportcert', '-rfc', ...storeOf('site', 'root'), '-file', 'root.pem');
  tool('keytool', '-delete', ...storeOf('site', 'root'));
}

/** Makes a later version with the same code. */
export function raiseVersion(web: string, to: string): void {
  const assets = join(web, 'assets');
  const script = readdirSync(assets).find((name) => /^index-.*\.js$/.test(name)) ?? '';
  const code = readFileSync(join(assets, script), 'utf8');
  const parts = code.split(new RegExp(`(["'\`])${version.replaceAll('.', '\\.')}\\1`));
  // Before it, the sign around it, and after it.
  if (parts.length !== 3) throw new Error('The version is not once in the page');
  writeFileSync(join(assets, script), `${parts[0]}"${to}"${parts[2]}`);
}

if (import.meta.main) {
  mkdirSync(join(TRIALS, 'res/raw'), { recursive: true });
  const web = join(ROOT, 'android/build/web');
  const newer = join(TRIALS, 'newer-web');
  makeWeb(join(ROOT, 'dist'), web);
  makeWeb(join(ROOT, 'dist'), newer);
  raiseVersion(newer, later(5));

  run(
    'docker',
    'build',
    '--quiet',
    '--tag=yahtzee-android-build',
    '--target=build',
    'scripts/android',
  );
  const rsa = ['-keyalg', 'RSA', '-keysize', '3072'];
  const ec = ['-keyalg', 'EC', '-groupname', 'secp256r1'];
  makeKey('app', rsa);
  makeKey('other', rsa);
  makeKey('update', ec);
  makeSiteKey(ec);
  cpSync(join(TRIALS, 'root.pem'), join(TRIALS, 'res/raw/trial_site.pem'));
  const updateKey = new X509Certificate(readFileSync(join(TRIALS, 'update.pem'))).publicKey;
  writeFileSync(
    join(TRIALS, 'update.pub'),
    updateKey.export({ type: 'spki', format: 'der' }).toString('base64'),
  );

  const made = (kind: string, name: string) =>
    cpSync(join(ROOT, `android/app/build/outputs/apk/${kind}`), join(TRIALS, name), {
      recursive: true,
    });
  gradle(`-PappVersion=${later(5)}`, '-Pweb=build/trials/newer-web', 'assembleTrial');
  made('trial', 'newer');
  // With another key, and everything else right.
  const keys = ['--ks', 'other.p12', '--ks-pass', `pass:${PASSWORD}`];
  tool('apksigner', 'sign', ...keys, '--out', 'newer/other-key.apk', 'newer/app-trial.apk');
  // The same later version, but its page does not start.
  cpSync(join(TRIALS, 'newer/app-trial.apk'), join(TRIALS, 'newer/part.apk'));
  const page = join(TRIALS, 'assets/public/index.html');
  mkdirSync(join(page, '..'), { recursive: true });
  const html = readFileSync(join(newer, 'index.html'), 'utf8');
  writeFileSync(page, html.replace(/<script type="module".*?<\/script>/, ''));
  const ours = ['--ks', 'app.p12', '--ks-pass', `pass:${PASSWORD}`];
  tool('jar', '-u', '-M', '-f', 'newer/part.apk', 'assets/public/index.html');
  tool('zipalign', '-f', '-p', '4', 'newer/part.apk', 'newer/part-2.apk');
  tool('apksigner', 'sign', ...ours, '--out', 'newer/never-starts.apk', 'newer/part-2.apk');
  gradle('testTrialUnitTest', 'assembleTrial', 'assembleRelease', 'assembleDebug');
}
