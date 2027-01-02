import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import {
  cpSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterAll, expect, test } from 'vitest';
import { sizeProblems, takeBuilt } from './make-release.ts';
import { cleanPath, isYes, keysIn, problemsBefore } from './release.ts';
import { usedBy } from './testing.ts';

const folder = mkdtempSync(join(tmpdir(), 'release-test-'));
afterAll(() => rmSync(folder, { recursive: true }));

test('no npm script makes a release, because npm puts the programs of packages first', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
  expect(JSON.stringify(scripts)).not.toContain('release.ts');
});

test('the programs of packages are never used next to the keys', () => {
  expect(cleanPath('/a/node_modules/.bin:/usr/bin:./bin::/b/node_modules:/bin')).toBe(
    '/usr/bin:/bin',
  );
});

test('nothing where the keys are uses a package', () => {
  const { files, packages } = usedBy('scripts/android/release.ts');
  expect(files.map((file) => basename(file))).toEqual(
    expect.arrayContaining(['rehearse.ts', 'phone.ts', 'online.ts', 'apk.ts', 'practice.ts']),
  );
  expect(packages).toEqual([]);
});

const start = (words: readonly string[], root = '.') => {
  try {
    const env = { ...process.env, CI: '', GITHUB_ACTIONS: '' };
    const stdio = 'pipe' as const;
    return execFileSync(process.execPath, [join(root, 'scripts/android/release.ts'), ...words], {
      env,
      stdio,
      encoding: 'utf8',
    });
  } catch (error) {
    return (error as { stderr: string }).stderr;
  }
};

test('it stops while the values are not real, and before it asks for a key', () => {
  // A copy, because here they will be real one day. Then this would look at what is online.
  const copy = join(folder, 'copy');
  for (const path of ['scripts', 'src/ui/app-name.ts', 'package.json']) {
    cpSync(path, join(copy, path), { recursive: true });
  }
  mkdirSync(join(copy, 'android'));
  const values = 'appId=com.example.dice.test\nupdateAddress=https://dice.test/\n';
  writeFileSync(join(copy, 'android/gradle.properties'), values);
  const git = (...words: string[]) =>
    execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@dice.test', ...words], {
      cwd: copy,
    });
  git('init', '--quiet');
  git('commit', '--quiet', '--allow-empty', '--message', 'test');
  for (const words of [[folder], [folder, '--first'], ['--check']]) {
    const said = start(words, copy);
    expect(said).toMatch(/^\nStopped: appId is not real: .*\.test\n/);
    expect(said).toContain('updateAddress is not real');
  }
});

test.each([
  [[]],
  [['--first']],
  [['--practise']],
  [['one', 'two']],
  [['one', '--practice']],
  [['one', '--check']],
  [['one', '--first', '--check']],
])('it does nothing for a command that it does not know: %j', (words) => {
  expect(start(words)).toContain('Say where the keys are');
});

/** Someone at a keyboard who types `typed`. `null`: they press Ctrl+D. */
function keyboard(typed: string | null) {
  const input = Object.assign(new PassThrough(), { isTTY: true });
  const output = Object.assign(new PassThrough(), { isTTY: true });
  input.end(typed === null ? '' : `${typed}\n`);
  return { input, output };
}

test('only the exact version is a yes', async () => {
  expect(await isYes('2.0.1', 'text', keyboard('2.0.1'))).toBe(true);
  for (const typed of ['', 'y', 'yes', '2.0.10', '2.0', 'v2.0.1', '2.0.1 no', null]) {
    expect(await isYes('2.0.1', 'text', keyboard(typed))).toBe(false);
  }
});

test('the question says what goes online', async () => {
  const keys = keyboard('no');
  await isYes('2.0.1', 'after 2.0.0', keys);
  expect(String(keys.output.read())).toMatch(/after 2\.0\.0\s+Type 2\.0\.1 to put it online/);
});

test('only a person at a keyboard can say yes', async () => {
  for (const side of ['input', 'output'] as const) {
    const keys = keyboard('2.0.0');
    keys[side].isTTY = false;
    await expect(isYes('2.0.0', '', keys)).rejects.toThrow('Only a person');
  }
});

const real = {
  id: 'com.example.dice',
  updateAddress: 'https://dice.example.com/',
  updateKey: generateKeyPairSync('ec', { namedCurve: 'P-256' })
    .publicKey.export({ type: 'spki', format: 'der' })
    .toString('base64'),
  appKey: 'ab'.repeat(32),
  page: 'https://play.example.com',
};
const fine = {
  side: () => ({ written: { side: 1, fingerprint: 'a' }, fingerprint: 'a', names: [] }),
  page: async () => ({ bytes: Buffer.from('page') }),
  main: (): string[] => [],
};

test('before it needs a key, `main`, the Android side and the page are right', async () => {
  expect(await problemsBefore(real, fine)).toEqual([]);
  const main = () => ['On GitHub, "Browser tests": failure'];
  expect(await problemsBefore(real, { ...fine, main })).toEqual(main());
  const side = () => ({ ...fine.side(), fingerprint: 'b' });
  expect(await problemsBefore(real, { ...fine, side })).toEqual([
    expect.stringContaining('Run `node scripts/android/side.ts` in a pull request'),
  ]);
  expect(await problemsBefore(real, { ...fine, page: async () => null })).toEqual([
    'https://play.example.com/get is not there. Publish the web app first',
  ]);
});

test('while something is not filled in it only says that, and where it says how', async () => {
  const never = () => {
    throw new Error('asked');
  };
  const problems = await problemsBefore(
    { ...real, updateKey: '' },
    { side: never, page: never, main: never },
  );
  expect(problems).toHaveLength(2);
  expect(problems[0]).toContain('updateKey');
  expect(problems[1]).toContain('"Once, before the first release" in docs/releasing.md');
  expect(readFileSync('docs/releasing.md', 'utf8')).toContain(
    '\n### Once, before the first release\n',
  );
});

test('the keys are all there, and not in the repo', () => {
  const keys = join(folder, 'keys');
  mkdirSync(keys);
  expect(() => keysIn(join(folder, 'nothing'))).toThrow('There is no folder');
  for (const name of ['app.p12', 'page-updates.pem', 'cloudflare.env']) {
    expect(() => keysIn(keys)).toThrow(name);
    writeFileSync(join(keys, name), '');
  }
  expect(keysIn(keys)).toContain('keys');
  // Also through a link.
  symlinkSync(keys, join(folder, 'link'));
  for (const way of [keys, join(folder, 'link')]) {
    expect(() => keysIn(way, folder)).toThrow('in the folder of the code');
  }
});

test('a build can only hand over a file, and never one of somewhere else', () => {
  const secret = join(folder, 'secret');
  writeFileSync(secret, 'secret');
  const name = 'app-release-unsigned.apk';
  const placeIn = (build: string) => {
    const place = join(folder, build, 'android/app/build/outputs/apk');
    mkdirSync(place, { recursive: true });
    return place;
  };
  const taken = join(folder, 'taken');
  mkdirSync(join(placeIn('good'), 'release'));
  writeFileSync(join(placeIn('good'), 'release', name), 'app');
  takeBuilt(join(folder, 'good'), taken);
  expect(readFileSync(taken, 'utf8')).toBe('app');

  mkdirSync(join(placeIn('link'), 'release'));
  symlinkSync(secret, join(placeIn('link'), 'release', name));
  expect(() => takeBuilt(join(folder, 'link'), taken)).toThrow('something else than a file');
  mkdirSync(join(placeIn('pile'), 'release', name), { recursive: true });
  expect(() => takeBuilt(join(folder, 'pile'), taken)).toThrow('something else than a file');
  // The folder is the link, and the file in it is a real one.
  mkdirSync(join(folder, 'elsewhere'));
  linkSync(secret, join(folder, 'elsewhere', name));
  symlinkSync(join(folder, 'elsewhere'), join(placeIn('folder'), 'release'));
  expect(() => takeBuilt(join(folder, 'folder'), taken)).toThrow('something else than a file');
});

test('web files that installed phones refuse are not released', () => {
  const java = readFileSync('android/app/src/main/java/app/dice/updates/Unpack.java', 'utf8');
  const problems = (files: number, bytes: number) =>
    sizeProblems(`${files} files, ${bytes} bytes uncompressed, 9 bytes compressed:  40.0%\n`, java);
  expect(problems(200, 20 * 2 ** 20)).toEqual([]);
  expect(problems(201, 1)).toHaveLength(1);
  expect(problems(1, 20 * 2 ** 20 + 1)).toHaveLength(1);
  // Also when one of both says something that we do not know.
  expect(sizeProblems('nothing', java)).toHaveLength(1);
  expect(sizeProblems('1 file, 1 bytes uncompressed', '')).toHaveLength(1);
});

test('GitHub can only practise', () => {
  for (const name of readdirSync('.github/workflows')) {
    const text = readFileSync(`.github/workflows/${name}`, 'utf8');
    for (const line of text.split('\n').filter((one) => one.includes('release.ts'))) {
      expect(line).toMatch(/node scripts\/android\/release\.ts --practice$/);
    }
  }
});
