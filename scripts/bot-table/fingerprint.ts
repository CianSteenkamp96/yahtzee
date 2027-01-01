import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const SCRIPT = resolve(ROOT, 'scripts/bot-table.ts');
/** The result itself. */
const TABLE = resolve(ROOT, 'src/bots/table.ts');

/** The script and every file that it imports, directly or through another. */
export function filesBehindTable(): string[] {
  const found = new Set([SCRIPT]);
  for (const file of found) {
    const imports = readFileSync(file, 'utf8').matchAll(/\b(?:from|import)\s*\(?\s*'(\.[^']+)'/g);
    for (const [, path] of imports) found.add(resolve(file, '..', path as string));
  }
  found.delete(TABLE);
  return [...found].sort();
}

/** Changes when anything changes that the table depends on. */
export function fingerprint(): string {
  const hash = createHash('sha256');
  for (const file of filesBehindTable()) {
    hash.update(
      `${relative(ROOT, file)}\n${readFileSync(file, 'utf8').replaceAll('\r\n', '\n')}\n`,
    );
  }
  return hash.digest('hex');
}
