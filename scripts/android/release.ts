/**
 * Puts a version of the Android app online, from the computer of the owner. See docs/releasing.md.
 *   node scripts/android/release.ts <folder with the keys> [--first]
 *   node scripts/android/release.ts --check       looks at what is online. Needs no key
 *   node scripts/android/release.ts --practice    everything, with throwaway keys and nothing online
 *
 * Nothing here or behind it uses a package, and there is no npm script for it: packages could bring their own `docker` or `git`.
 */
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, realpathSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { run as runQuietly } from '../publish.ts';
import { type Images, jobs, wordsOf } from './containers.ts';
import { mainProblems } from './main-branch.ts';
import { checkOnline, makeRelease, toolsIn } from './make-release.ts';
import { practise } from './practice.ts';
import { readSide } from './side.ts';
import { online, type Place } from './site.ts';
import { notReal, type Values, valuesIn } from './values.ts';

const ROOT = join(import.meta.dirname, '../..');

/** Without the programs of packages. */
export const cleanPath = (path: string): string =>
  path
    .split(':')
    .filter((folder) => folder.startsWith('/') && !folder.split('/').includes('node_modules'))
    .join(':');

type Terminal = { readonly isTTY?: boolean };
type Keyboard = {
  readonly input: NodeJS.ReadableStream & Terminal;
  readonly output: NodeJS.WritableStream & Terminal;
};

/** Only someone at the keyboard can say yes, and not with a habit: the exact version is the only yes. */
export async function isYes(
  version: string,
  summary: string,
  { input, output }: Keyboard = { input: process.stdin, output: process.stdout },
): Promise<boolean> {
  if (!input.isTTY || !output.isTTY) throw new Error('Only a person can say yes');
  const question = createInterface({ input, output });
  const text = `\n${summary}\n\nType ${version} to put it online, or anything else to stop: `;
  // With Ctrl+D there is never an answer.
  const nothing = once(question, 'close').then(() => '');
  const answer = await Promise.race([question.question(text), nothing]);
  question.close();
  return answer.trim() === version;
}

/** The folder with the keys, if everything is there. */
export function keysIn(folder: string, root = ROOT): string {
  if (!existsSync(folder)) throw new Error(`There is no folder ${folder}`);
  const keys = realpathSync(folder);
  if (!relative(realpathSync(root), keys).startsWith('..')) {
    throw new Error('The keys are in the folder of the code. Take them out, this repo is public');
  }
  for (const name of ['app.p12', 'page-updates.pem', 'cloudflare.env']) {
    if (!existsSync(join(keys, name)))
      throw new Error(`${name} is not in the folder with the keys`);
  }
  return keys;
}

/** What still has to be filled in, and where it says how. */
function notFilledIn(values: Values): string[] {
  const problems = notReal(values);
  const how = 'Fill this in first: see "Once, before the first release" in docs/releasing.md';
  return problems.length > 0 ? [...problems, how] : [];
}

/** Everything that has to be right before this needs a key. Only a test gives `ask`. */
export async function problemsBefore(
  values: Values,
  ask = {
    side: readSide,
    page: () => online(values.page).look('/get'),
    main: () => mainProblems(ROOT),
  },
): Promise<string[]> {
  const problems = notFilledIn(values);
  // Everything else would only hide that these have to come first.
  if (problems.length > 0) return problems;
  const { written, fingerprint } = ask.side();
  if (written.fingerprint !== fingerprint) {
    problems.push(
      'android/side.json is not right. Run `node scripts/android/side.ts` in a pull request',
    );
  }
  if (!(await ask.page()))
    problems.push(`${values.page}/get is not there. Publish the web app first`);
  return [...problems, ...ask.main()];
}

/** The real place at Cloudflare. */
const cloudflare =
  (values: Values, keys: string) =>
  (images: Images, temporary: string, clean: string): Place => ({
    ...online(values.updateAddress),
    async put(site) {
      const tools = toolsIn(temporary, images, clean);
      // It can print the name of the account.
      const words = wordsOf(jobs.upload(images, tools, keys, site));
      const code = await runQuietly('docker', words, console.log);
      if (code !== 0)
        throw new Error('The upload failed. See "When a release stops" in docs/releasing.md');
    },
  });

async function main(words: readonly string[]) {
  const options = words.filter((word) => word.startsWith('--'));
  const [folder, ...more] = words.filter((word) => !word.startsWith('--'));
  const [option] = options;
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const isAlone = !folder && options.length === 1;
  if (isAlone && option === '--practice') return practise(commit);
  const isRight = folder && more.length === 0 && (options.length === 0 || option === '--first');
  if (!(isAlone && option === '--check') && (!isRight || options.length > 1)) {
    throw new Error('Say where the keys are, or --check, or --practice. See docs/releasing.md');
  }
  const values = valuesIn(ROOT);
  if (isAlone) {
    const problems = notFilledIn(values);
    if (problems.length > 0) throw new Error(problems.join('\n'));
    return checkOnline(values, online(values.updateAddress), commit);
  }
  if (process.env.CI) throw new Error('Never on GitHub');
  const problems = await problemsBefore(values);
  if (problems.length > 0) throw new Error(problems.join('\n'));
  const keys = keysIn(folder ?? '');
  const isFirst = option === '--first';
  const place = cloudflare(values, keys);
  const done = await makeRelease({ commit, keys, place, isFirst, isYes, games: 1 });
  if (!done.isOnline) return console.log('Nothing went online.');
  console.log(`\n${done.version} is online. Now an old app gets it from there.`);
  await checkOnline(values, online(values.updateAddress), commit);
  console.log('\nDone. Make a copy of the folder with the keys: the new APK is in it.');
}

if (import.meta.main) {
  process.env.PATH = cleanPath(process.env.PATH ?? '');
  await main(process.argv.slice(2)).then(
    () => process.exit(0),
    (problem: Error) => {
      console.error(`\nStopped: ${problem.message}`);
      process.exit(1);
    },
  );
}
