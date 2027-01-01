/** What the app says about itself. vite.config.ts gives it to the app, so there is one list of credits. */
import { readFileSync } from 'node:fs';

export type About = {
  readonly version: string;
  /** From `CREDITS.md`. */
  readonly credits: readonly Credit[];
  /** Each once, because some are of more than one. */
  readonly texts: readonly string[];
};
type Credit = {
  readonly name: string;
  readonly licence: string;
  /** The place in `texts` of the whole licence, for a package that is in the app. They all ask us to hand it over. */
  readonly text: number | null;
};

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/** The rows of a table in Markdown, with only the words of its links and code. */
const rowsOf = (markdown: string) =>
  markdown
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .slice(2)
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) =>
          cell
            .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replaceAll('`', '')
            .trim(),
        ),
    );

/**
 * `packages` has the licence of each npm package in the app. Each needs a line in `CREDITS.md`. What Gradle adds brings no text, and
 * `common` has one for each licence.
 */
export function creditsOf(
  markdown: string,
  packages: ReadonlyMap<string, string>,
  common: ReadonlyMap<string, string>,
): Pick<About, 'credits' | 'texts'> {
  const rows = rowsOf(markdown);
  const missing = [...packages.keys()].filter((name) => !rows.some((row) => row[2] === name));
  if (missing.length > 0) throw new Error(`Not in CREDITS.md: ${missing}`);
  const texts: string[] = [];
  const credits = rows.map(([name = '', licence = '', packageName = '']) => {
    const isPackage = packageName !== '' && packageName !== 'None';
    if (!isPackage) return { name, licence, text: null };
    const text = packages.get(packageName) ?? common.get(licence);
    if (!text) throw new Error(`No text of the licence: ${packageName}`);
    if (!texts.includes(text)) texts.push(text);
    return { name, licence, text: texts.indexOf(text) };
  });
  return { credits, texts };
}

/** The libraries in Gradle's lock file that `CREDITS.md` does not name. `androidx.*` names a whole family. */
export function groupsWithoutCredit(markdown: string, lock: string): string[] {
  const named = rowsOf(markdown).map(([, , name = '']) => name);
  const groups = lock.match(/^[\w.-]+(?=:.*releaseRuntimeClasspath)/gm) ?? [];
  const isNamed = (group: string) =>
    named.some((name) =>
      name.endsWith('.*') ? `${group}.`.startsWith(name.slice(0, -1)) : group === name,
    );
  return [...new Set(groups)].filter((group) => !isNamed(group));
}

export function readAbout(): About {
  const { version, dependencies } = JSON.parse(read('package.json')) as {
    version: string;
    dependencies: Record<string, string>;
  };
  const packages = new Map(
    Object.keys(dependencies).map((name) => [name, read(`node_modules/${name}/LICENSE`).trim()]),
  );
  const common = new Map([['Apache-2.0', read('scripts/android/apache-2.0.txt').trim()]]);
  return { version, ...creditsOf(read('CREDITS.md'), packages, common) };
}
