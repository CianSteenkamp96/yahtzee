/** What the app says about itself. vite.config.ts gives it to the app, so there is one list of credits. */
import { readFileSync } from 'node:fs';

export type About = {
  readonly version: string;
  /** From `CREDITS.md`. */
  readonly credits: readonly Credit[];
};
type Credit = {
  readonly name: string;
  readonly licence: string;
  /** All of the licence, for a package that is in the app. MIT and OFL ask us to hand it over. */
  readonly text: string | null;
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

/** `texts` has the licence of each package in the app. Each needs a line in `CREDITS.md`. */
export function creditsOf(markdown: string, texts: ReadonlyMap<string, string>): Credit[] {
  const rows = rowsOf(markdown);
  const missing = [...texts.keys()].filter((name) => !rows.some((row) => row[2] === name));
  if (missing.length > 0) throw new Error(`Not in CREDITS.md: ${missing}`);
  return rows.map(([name = '', licence = '', packageName = '']) => ({
    name,
    licence,
    text: texts.get(packageName) ?? null,
  }));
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
  const texts = new Map(
    Object.keys(dependencies).map((name) => [name, read(`node_modules/${name}/LICENSE`).trim()]),
  );
  return { version, credits: creditsOf(read('CREDITS.md'), texts) };
}
