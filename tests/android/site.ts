import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { later, PASSWORD, raiseVersion, TRIALS } from '../../scripts/android/trials.ts';
import { adb, inside, shell } from './phone.ts';

/** The site that the app on the phone looks at. It runs next to the phone, in the same container. */

const sh = (command: string, input?: Buffer) => inside(['sh', '-c', command], input);
const put = (path: string, content: Buffer | string) =>
  sh(`cat > ${path}`, Buffer.from(content as string));

export async function openSite() {
  connect();
  sh('mkdir -p /tmp/site /tmp/keys');
  clearSite();
  const own = (name: string) => readFileSync(new URL(name, import.meta.url));
  put('/tmp/Site.java', own('Site.java'));
  put('/tmp/Sign.java', own('../../scripts/android/Sign.java'));
  for (const name of ['site', 'app', 'update', 'other']) {
    put(`/tmp/keys/${name}.p12`, readFileSync(join(TRIALS, `${name}.p12`)));
  }
  inside([
    'bash',
    '-c',
    `isOpen() { (exec 3<>/dev/tcp/127.0.0.1/8443) 2>/dev/null; }
    # One from before may have another key.
    isOpen && cmp -s /tmp/keys/site.p12 /tmp/site.p12 && exit
    [ -f /tmp/site.pid ] && kill "$(cat /tmp/site.pid)" 2>/dev/null
    while isOpen; do sleep 0.2; done
    cp /tmp/keys/site.p12 /tmp/site.p12
    java /tmp/Site.java /tmp/site /tmp/site.p12 ${PASSWORD} >/dev/null 2>&1 &
    echo $! > /tmp/site.pid
    for _ in $(seq 100); do isOpen && exit; sleep 0.2; done
    exit 1`,
  ]);
}
/** If the phone can reach the site. It forgets the way when it restarts. */
export const connect = (isOn = true) =>
  void (isOn ? adb('reverse', 'tcp:8443', 'tcp:8443') : adb('reverse', '--remove-all'));
/** Nobody put a new version there. */
export const clearSite = () =>
  void sh('rm -rf /tmp/site && mkdir /tmp/site && touch /tmp/site-asked');
/** What the app asked for since the last time, such as `latest` and `web`. */
export const asked = () =>
  sh('cat /tmp/site-asked; : > /tmp/site-asked')
    .split('\n')
    .filter(Boolean)
    .map((name) => name.replace(/-.*/, ''));
/** See Site.java. */
export const setSite = (word: 'cut' | 'elsewhere', isSo: boolean) =>
  void sh(isSo ? `touch /tmp/site/${word}` : `rm -f /tmp/site/${word}`);
const MAIN = /<script type="module"[^>]*src="([^"]*)"><\/script>/;
/** What can be wrong with a version, or different. Each is code for its page, where `MAIN` starts the app. */
export const FAULTS = {
  none: 'START()',
  /** It draws nothing. */
  'never starts': '',
  /** It saves the game in a way that only later versions know, and then fails. */
  'new games': `
    const request = indexedDB.open('games');
    request.onsuccess = () => {
      const store = request.result.transaction('current', 'readwrite').objectStore('current');
      const read = store.get('game');
      read.onsuccess = () => store.put({ ...read.result, version: 2 }, 'game');
    };`,
  /** It knows those games. */
  'knows new games': `
    const request = indexedDB.open('games');
    request.onsuccess = () => {
      const change = request.result.transaction('current', 'readwrite');
      const store = change.objectStore('current');
      const read = store.get('game');
      read.onsuccess = () => read.result && store.put({ ...read.result, version: 1 }, 'game');
      change.oncomplete = () => { request.result.close(); START(); };
    };`,
} as const;
export type Fault = keyof typeof FAULTS;

/** The page with the version that is so much later, as a zip. */
function webOf(version: string, fault: Fault): Buffer {
  const place = mkdtempSync(join(tmpdir(), 'web-'));
  try {
    const web = join(place, 'web');
    cpSync(join(TRIALS, '../web'), web, { recursive: true });
    raiseVersion(web, version);
    const page = readFileSync(join(web, 'index.html'), 'utf8');
    const [whole, main] = page.match(MAIN) ?? [];
    if (!whole || !main) throw new Error('The page looks different now');
    if (fault !== 'none') {
      const code = FAULTS[fault].replaceAll('START()', `import('${main}')`);
      writeFileSync(join(web, 'fault.js'), code);
      writeFileSync(
        join(web, 'index.html'),
        page.replace(whole, '<script type="module" src="/fault.js"></script>'),
      );
    }
    sh('rm -rf /tmp/web && mkdir /tmp/web');
    sh(
      'tar -x -m -C /tmp/web',
      execFileSync('tar', ['-c', '-C', web, '.'], { maxBuffer: 2 ** 26 }),
    );
    return execFileSync(
      'docker',
      [
        'exec',
        process.env.ANDROID_PHONE ?? 'yahtzee-android-phone',
        'sh',
        '-c',
        'cd /tmp/web && jar -c -M -f /tmp/web.zip . && cat /tmp/web.zip',
      ],
      { maxBuffer: 2 ** 26 },
    );
  } finally {
    rmSync(place, { recursive: true });
  }
}

type Release = {
  /** How many versions after the one in the app. Less than 0 is an older one. */
  more: number;
  fault?: Fault;
  /** An APK, for when the Android side has to change too. */
  apk?: string;
  key?: 'update' | 'app' | 'other';
  /** Says that the update key was stolen. */
  isReset?: boolean;
  /** Changes one byte of the file after signing. */
  isSpoiled?: boolean;
};

/** Puts a version on the site. Gives its name. */
export function publish({
  more,
  fault = 'none',
  apk,
  key = 'update',
  isReset,
  isSpoiled,
}: Release): string {
  const version = later(more);
  const side = JSON.parse(readFileSync('android/side.json', 'utf8')).side + (apk ? 1 : 0);
  const files = {
    web: webOf(version, fault),
    apk: apk ? readFileSync(join(TRIALS, apk)) : Buffer.from('none'),
  };
  const lineOf = (name: 'web' | 'apk') => {
    const hash = createHash('sha256').update(files[name]).digest('hex');
    return `${name}=${name}-${version} ${files[name].length} ${hash}`;
  };
  const id = shell('pm list packages -3').replace('package:', '');
  const lines = [
    `app=${id}`,
    `version=${version}`,
    `side=${side}`,
    'android=26',
    lineOf('web'),
    lineOf('apk'),
    ...(isReset ? ['reset=yes'] : []),
    '',
  ].join('\n');
  const taken = files[apk ? 'apk' : 'web'];
  if (isSpoiled) taken[taken.length >> 1] = (taken[taken.length >> 1] ?? 0) ^ 1;
  put(`/tmp/site/web-${version}`, files.web);
  put(`/tmp/site/apk-${version}`, files.apk);
  put('/tmp/lines', lines);
  sh(
    `KEY_PASSWORD=${PASSWORD} java /tmp/Sign.java /tmp/keys/${key}.p12 < /tmp/lines > /tmp/signed && mv /tmp/signed /tmp/site/latest`,
  );
  return version;
}
