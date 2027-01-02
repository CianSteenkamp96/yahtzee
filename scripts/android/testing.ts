/** For tests: what a script uses, directly or through others. */
import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

const IMPORT = /(?:\bfrom\s+|\bimport\s+|\bimport\(\s*)['"]([^'"]+)['"]/g;

export function usedBy(...starts: readonly string[]) {
  const files = new Set<string>();
  const packages = new Set<string>();
  const follow = (path: string) => {
    const file = relative('.', path);
    if (files.has(file)) return;
    files.add(file);
    for (const [, from = ''] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      if (from.startsWith('.')) follow(resolve(dirname(file), from));
      else if (!from.startsWith('node:')) packages.add(`${file}: ${from}`);
    }
  };
  for (const start of starts) follow(start);
  return { files: [...files], packages: [...packages] };
}
