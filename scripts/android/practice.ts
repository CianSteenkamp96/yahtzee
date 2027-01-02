/**
 * Makes some releases with throwaway keys, and a folder as the site: node scripts/android/release.ts --practice
 * It goes through every step of a real one, except the checks of `main`, the question and the upload. GitHub does this too.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Images, jobs, makeImages, makeKeys, run } from './containers.ts';
import { stepsAfter } from './latest.ts';
import { exportTo, makeRelease, type Order, toolsIn } from './make-release.ts';
import { withTemporary } from './temporary.ts';

/** Nobody has this address. In the rehearsal the phone is led to our own site. */
const ADDRESS = 'https://practice-android.practice.workers.dev/';

const edit = (path: string, change: (text: string) => string) => {
  const text = readFileSync(path, 'utf8');
  const changed = change(text);
  if (changed === text) throw new Error(`${path} looks different now`);
  writeFileSync(path, changed);
};
const must = (isSo: boolean, what: string) => {
  if (!isSo) throw new Error(`The practice failed: ${what}`);
  console.log(`\n✓ ${what}`);
};

export const practise = (commit: string): Promise<void> =>
  withTemporary((temporary) => practiseIn(temporary, commit));

async function practiseIn(temporary: string, commit: string): Promise<void> {
  if (
    execFileSync('git', ['status', '--porcelain'], { cwd: import.meta.dirname, encoding: 'utf8' })
  ) {
    console.log('There are changes that are not in a commit. This practises the last commit.');
  }
  const clean = exportTo(join(temporary, 'clean'), commit);
  const keys = join(temporary, 'keys');
  const site = join(temporary, 'online');
  const store = join(temporary, 'store');
  for (const folder of [keys, site]) mkdirSync(folder);
  run(makeKeys(makeImages(clean), keys));
  const fingerprint = readFileSync(join(keys, 'fingerprint.txt'), 'utf8').split('=')[1]?.trim();
  const updateKey = readFileSync(join(keys, 'page-updates-public.pem'), 'utf8')
    .split('\n')
    .filter((line) => !line.startsWith('-'))
    .join('');

  const latestIn = (folder: string) => {
    const path = join(folder, 'latest');
    return existsSync(path) ? readFileSync(path, 'utf8') : null;
  };
  let uploads = 0;
  let isFirstUpload = true;
  const place = (images: Images, folder: string, copy: string) => ({
    async look(name: string) {
      const path = join(site, name);
      return existsSync(path) ? { bytes: readFileSync(path) } : null;
    },
    async put(made: string) {
      uploads++;
      if (isFirstUpload && latestIn(join(made, 'files')) !== latestIn(site)) {
        throw new Error('The first upload has another list than what is online');
      }
      isFirstUpload = false;
      // If Cloudflare's own program takes our settings. Without a key and without a network, and never on our own computers.
      if (process.env.GITHUB_ACTIONS)
        run(jobs.tryUpload(images, toolsIn(folder, images, copy), made));
      rmSync(site, { recursive: true });
      cpSync(join(made, 'files'), site, { recursive: true });
    },
  });
  const first = JSON.parse(readFileSync(join(clean, 'package.json'), 'utf8')).version as string;
  const versions = [first];
  for (let more = 0; more < 3; more++) versions.push(stepsAfter(versions[more] ?? '')[0] ?? '');
  const [, second = '', third = '', broken = ''] = versions;

  type Kind = Partial<Pick<Order, 'isFirst' | 'games'>> & { newSide?: boolean; isBroken?: boolean };
  const release = async (version: string, kind: Kind) => {
    console.log(`\n\n#### Practice: ${version}`);
    const before = uploads;
    isFirstUpload = true;
    return makeRelease({
      ...{ commit, keys, place, store, isFirst: false, games: 0, ...kind },
      async isYes(asked, summary) {
        console.log(`\n${summary}`);
        must(asked === version && uploads === before, 'Nothing goes online before the question');
        return true;
      },
      change(copy) {
        edit(join(copy, 'android/gradle.properties'), (text) =>
          text
            // An APK of the practice can never take the place of the real app.
            .replace(/^appId=.*$/m, '$&.practice')
            .replace(/^updateAddress=.*$/m, `updateAddress=${ADDRESS}`)
            .replace(/^updateKey=.*$/m, `updateKey=${updateKey}`)
            .replace(/^appKey=.*$/m, `appKey=${fingerprint}`),
        );
        if (version !== first) {
          edit(join(copy, 'package.json'), (text) =>
            text.replace(`"version": "${first}"`, `"version": "${version}"`),
          );
        }
        if (kind.newSide) {
          edit(join(copy, 'android/side.json'), (text) =>
            text.replace(/"side": (\d+)/, (_, side) => `"side": ${Number(side) + 1}`),
          );
        }
        if (kind.isBroken) edit(join(copy, 'src/ui/main.tsx'), () => '');
      },
    });
  };

  const latest = () => latestIn(site) ?? '';
  await release(first, { isFirst: true });
  must(latest().includes(`\nversion=${first}\n`), 'The first version is online');
  await release(second, { games: 1 });
  must(latest().includes(`\nbefore=${first}\n`), 'A phone took the second as web files');
  await release(third, { newSide: true });
  must(latest().includes(`\nversion=${third}\n`), 'Phones with both took the third as an APK');

  const before = latest();
  const problem = await release(broken, { newSide: true, isBroken: true }).then(
    () => 'nothing',
    (error: Error) => error.message,
  );
  must(
    problem === `${broken} did not start`,
    `A version that does not start is stopped: ${problem}`,
  );
  must(latest() === before, 'And it did not go online');
}
