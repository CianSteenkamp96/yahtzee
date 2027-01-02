/**
 * The first step of the check "Android release". Making four releases takes half an hour, so a pull request that changes nothing
 * that matters to one does not wait for it. On `main`, and in doubt, it always runs.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

/** Folders end in `/`. All of `scripts/`, because those of a release use others. `matters.test.ts` looks if something is missing. */
const MATTERS = [
  '.github/',
  'android/',
  'public/',
  'scripts/',
  'src/platform/',
  'tests/android/',
  '.nvmrc',
  'CREDITS.md',
  'get.html',
  'index.html',
  'package-lock.json',
  'package.json',
  'src/ui/app-name.ts',
  'src/ui/main.tsx',
  'vite.config.ts',
];

export const matters = (changed: readonly string[]): boolean =>
  changed.length === 0 ||
  changed.some((path) =>
    MATTERS.some((one) => (one.endsWith('/') ? path.startsWith(one) : path === one)),
  );

/** What a pull request changes. GitHub checks it out as a merge: first its base, and then the change. */
export function changedIn(root: string): string[] {
  const git = (...words: string[]) =>
    execFileSync('git', words, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  git('rev-parse', '--verify', 'HEAD^2');
  // A file that moved counts at both places.
  const changed = git('diff', '--name-only', '--no-renames', '-z', 'HEAD^1', 'HEAD');
  return changed.split('\0').filter(Boolean);
}

function canSkip(): boolean {
  if (process.env.GITHUB_EVENT_NAME !== 'pull_request') return false;
  try {
    return !matters(changedIn('.'));
  } catch (problem) {
    console.log(`Could not compare: ${(problem as Error).message}`);
    return false;
  }
}

if (import.meta.main) {
  const isSkipped = canSkip();
  console.log(
    isSkipped
      ? '::notice::Nothing here matters to an Android release, so none is made. On main it always is.'
      : 'This can matter to an Android release, so the practice runs.',
  );
  if (isSkipped) appendFileSync(process.env.GITHUB_OUTPUT ?? '', 'matters=no\n');
}
