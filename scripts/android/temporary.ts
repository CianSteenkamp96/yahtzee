import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

/** A folder outside the repo for what `work` makes. It is gone as soon as that ends, however it ends. */
export async function withTemporary<Made>(work: (folder: string) => Promise<Made>): Promise<Made> {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'release-')));
  const remove = () => {
    try {
      rmSync(folder, { recursive: true, force: true });
    } catch (problem) {
      // What went wrong before it is more important, and the folder around this one has to go as well.
      console.error(`Remove ${folder} yourself: ${(problem as Error).message}`);
    }
  };
  const stop = () => process.exit(1);
  process.on('exit', remove);
  for (const signal of SIGNALS) process.on(signal, stop);
  try {
    return await work(folder);
  } finally {
    remove();
    process.off('exit', remove);
    for (const signal of SIGNALS) process.off(signal, stop);
  }
}
