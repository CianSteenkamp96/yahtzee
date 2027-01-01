/**
 * Puts the built app online, or goes back to the version before it: node scripts/publish.ts deploy | back
 *
 * Only `.github/workflows/publish.yml` runs this. The log of it is public, and `wrangler` can print the name of
 * the account, which is often an email address. So only what we know is shown.
 */
import { spawn } from 'node:child_process';

const WRANGLER = 'node_modules/wrangler/bin/wrangler.js';
export const COMMANDS = {
  deploy: [WRANGLER, 'deploy'],
  back: [WRANGLER, 'rollback', '--yes', '--message', 'What came online was not what was tested'],
} as const;

/** What may be shown, and nothing around it. */
const SAFE = [
  /Uploaded \d+ files/,
  /Current Version ID: [0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,
];

export const publicLines = (output: string): string[] =>
  output.split('\n').flatMap((line) => {
    const code = /\[code: (\d+)\]/.exec(line);
    if (code) return [`Cloudflare gives code ${code[1]}`];
    return SAFE.flatMap((safe) => safe.exec(line)?.[0] ?? []);
  });

/** Gives the exit code. */
export function run(
  program: string,
  options: readonly string[],
  show: (line: string) => void,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(program, options, { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8').on('data', (text: string) => {
        output += text;
      });
    }
    child.on('error', reject);
    child.on('close', (code) => {
      for (const line of publicLines(output)) show(line);
      resolve(code ?? 1);
    });
  });
}

if (import.meta.main) {
  const command = COMMANDS[process.argv[2] as keyof typeof COMMANDS];
  if (!command) throw new Error('Say deploy or back');
  process.exitCode = await run(process.execPath, command, console.log);
  console.log(process.exitCode === 0 ? 'Done.' : 'That did not work.');
}
