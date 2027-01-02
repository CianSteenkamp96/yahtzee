/**
 * Every container that makes a release. Who sees a key, and who can reach the network, is decided here and nowhere else.
 * `containers.test.ts` holds it.
 */
import { execFileSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';

/** The ids of the images, so nothing can put another one in their place. */
export type Images = { readonly build: string; readonly page: string; readonly emulator: string };

export type Job = {
  readonly image: string;
  readonly words: readonly string[];
  readonly isOnline?: true;
  /** Folders and files of this computer, and where they are in the container. */
  readonly reads?: Readonly<Record<string, string>>;
  readonly writes?: Readonly<Record<string, string>>;
  readonly folder?: string;
  /** A folder that goes away with the container. */
  readonly scratch?: string;
  /** Goes in through stdin. `null`: someone types it. */
  readonly password?: string | null;
};

/** Makes all images from a clean copy of the commit. */
export function makeImages(clean: string): Images {
  const image = (target: string) =>
    execFileSync('docker', ['build', '--quiet', '--target', target, `${clean}/scripts/android`], {
      encoding: 'utf8',
    }).trim();
  return { page: image('page'), build: image('build'), emulator: image('emulator') };
}

export const jobs = {
  /** `npm ci` in a folder that has only to be there for it. No package runs anything. */
  install: ({ page }: Images, folder: string): Job => ({
    image: page,
    isOnline: true,
    writes: { [folder]: '/app' },
    words: ['npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund'],
  }),
  buildPage: ({ page }: Images, build: string): Job => ({
    image: page,
    writes: { [build]: '/app' },
    words: [
      'sh',
      '-ec',
      'node node_modules/vite/bin/vite.js build; node scripts/android/web.ts dist android/build/web',
    ],
  }),
  /** Its store begins empty, so nothing that another branch built here can be in it. */
  buildApk: ({ build: image }: Images, build: string, store: string): Job => ({
    image,
    isOnline: true,
    writes: { [build]: '/app', [store]: '/gradle' },
    folder: '/app/android',
    words: ['./gradlew', '--no-daemon', '--console', 'plain', 'assembleRelease'],
  }),
  /** `apksigner` itself asks for the password when nobody gives it. */
  signApk: ({ build }: Images, keys: string, password: string | null, folder: string): Job => ({
    image: build,
    reads: { [`${keys}/app.p12`]: '/app.p12' },
    writes: { [folder]: '/work' },
    folder: '/work',
    password,
    words: [
      ...['apksigner', 'sign', '--ks', '/app.p12', '--ks-pass', 'stdin'],
      ...['--v4-signing-enabled', 'false', '--out', 'signed.apk', 'unsigned.apk'],
    ],
  }),
  /** The files of the page, out of the APK. So phones get the same with both. It cannot change the APK that we just checked. */
  takeWeb: ({ build }: Images, apk: string, folder: string): Job => ({
    image: build,
    reads: { [apk]: '/signed.apk' },
    writes: { [folder]: '/web' },
    folder: '/tmp',
    words: [
      'sh',
      '-ec',
      'jar -x -f /signed.apk assets/public; jar -c -M -f /web/web.zip -C assets/public .; unzip -Zt /web/web.zip',
    ],
  }),
  signList: ({ build }: Images, clean: string, keys: string, folder: string): Job => ({
    image: build,
    reads: {
      [`${keys}/page-updates.pem`]: '/update.pem',
      [`${clean}/scripts/android/sign.sh`]: '/sign.sh',
    },
    writes: { [folder]: '/work' },
    folder: '/work',
    words: ['sh', '-ec', 'sh /sign.sh /update.pem lines > latest'],
  }),
  /** `tools` has what `install` put there. `site` has `wrangler.json` and the folder `files`. */
  upload: ({ page }: Images, tools: string, keys: string, site: string): Job => ({
    ...wrangler(page, tools, site),
    isOnline: true,
    reads: {
      ...wrangler(page, tools, site).reads,
      [`${keys}/cloudflare.env`]: '/cloudflare.env',
    },
    words: ['node', '--env-file=/cloudflare.env', WRANGLER, 'deploy'],
  }),
  /** The same without a key and without a network: it only says if the settings are right. */
  tryUpload: ({ page }: Images, tools: string, site: string): Job => ({
    ...wrangler(page, tools, site),
    words: ['node', WRANGLER, 'deploy', '--dry-run'],
  }),
};

/** Keys that protect nothing, with the names and the form of the real ones. Only for the practice. */
export const makeKeys = ({ build }: Images, keys: string): Job => ({
  image: build,
  writes: { [keys]: '/keys' },
  folder: '/keys',
  words: [
    'sh',
    '-ec',
    `printf trial-only > password.txt
    keytool -genkeypair -storetype PKCS12 -keystore app.p12 -storepass trial-only -alias app -keyalg RSA -keysize 3072 -dname CN=practice -validity 30
    keytool -exportcert -rfc -keystore app.p12 -storepass trial-only -alias app | openssl x509 -noout -fingerprint -sha256 > fingerprint.txt
    openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out page-updates.pem
    openssl pkey -in page-updates.pem -pubout -out page-updates-public.pem`,
  ],
});

const WRANGLER = '/tools/node_modules/wrangler/bin/wrangler.js';
/** It wants to write next to its settings, and that stays in the container. */
const wrangler = (image: string, tools: string, site: string) => ({
  image,
  folder: '/work',
  scratch: '/work',
  reads: {
    [tools]: '/tools',
    [`${site}/wrangler.json`]: '/work/wrangler.json',
    [`${site}/files`]: '/work/files',
  },
});

export function wordsOf(job: Job): string[] {
  const mounts = (all: Job['reads'], end: string) =>
    Object.entries(all ?? {}).flatMap(([from, to]) => [
      '--mount',
      `type=bind,src=${from},dst=${to}${end}`,
    ]);
  return [
    ...['run', '--rm', '--cap-drop=ALL', '--security-opt=no-new-privileges'],
    `--user=${process.getuid?.()}:${process.getgid?.()}`,
    ...(job.isOnline ? [] : ['--network=none']),
    ...(job.password === undefined ? [] : [job.password === null ? '-it' : '-i']),
    ...(job.scratch ? [`--tmpfs=${job.scratch}:mode=1777`] : []),
    ...mounts(job.reads, ',readonly'),
    ...mounts(job.writes, ''),
    ...(job.folder ? [`--workdir=${job.folder}`] : []),
    job.image,
    ...job.words,
  ];
}

/** Runs it, shows what it says, and fails when it fails. `password` is a file here, which goes in without being read. */
export function run(job: Job): void {
  const input = job.password ? openSync(job.password, 'r') : null;
  try {
    const stdin = input ?? (job.password === null ? 'inherit' : 'ignore');
    execFileSync('docker', wordsOf(job), { stdio: [stdin, 'inherit', 'inherit'] });
  } finally {
    if (input !== null) closeSync(input);
  }
}
/** The same, and gives what it says. */
export const ask = (job: Job): string => execFileSync('docker', wordsOf(job), { encoding: 'utf8' });
