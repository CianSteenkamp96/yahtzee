/** If this copy of the repo is exactly what GitHub has on `main` and tested. Only the practice goes without. */
import { execFileSync } from 'node:child_process';

/** The checks that `main` needs, see docs/releasing.md. */
export const CHECKS = [
  'Lint, types, unit tests and build',
  'Browser tests',
  'Android app',
  'Android updates',
  'Android release',
  'Secrets and dependencies',
];

export type Check = {
  readonly name: string;
  readonly conclusion: string | null;
  readonly app: { readonly slug: string };
};

/** What is not right. Each check counts once: the newest of its name. */
export const checkProblems = (runs: readonly Check[]): string[] =>
  CHECKS.flatMap((name) => {
    // An app of someone else could use the same name.
    const run = runs.find((one) => one.name === name && one.app.slug === 'github-actions');
    return run?.conclusion === 'success' ? [] : [`"${name}": ${run?.conclusion ?? 'not finished'}`];
  });

export function mainProblems(root: string): string[] {
  const ask = (program: string, ...words: string[]) =>
    execFileSync(program, words, { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 26 }).trim();
  const commit = ask('git', 'rev-parse', 'HEAD');
  const problems: string[] = [];
  if (ask('git', 'status', '--porcelain'))
    problems.push('There are changes that are not in a commit');
  const main = ask('git', 'ls-remote', 'origin', 'refs/heads/main').split('\t')[0];
  if (main !== commit) return [...problems, `This is ${commit}, and \`main\` on GitHub is ${main}`];
  // `filter=latest` is how it answers: of a check that ran twice only the last.
  const path = `repos/{owner}/{repo}/commits/${commit}/check-runs?per_page=100`;
  const runs: Check[] = JSON.parse(ask('gh', 'api', path)).check_runs;
  return [...problems, ...checkProblems(runs).map((one) => `On GitHub, ${one}`)];
}
