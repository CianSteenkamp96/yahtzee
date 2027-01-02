/**
 * Compares what is online with the built app and its rooms: node scripts/online.ts [address]
 *
 * Every file and every header has to be the same. Only reads, so anybody can run it. The address is ours, if there is no other.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PROTOCOL, protocolOf } from '../src/protocol/index.ts';
import { pathsIn } from './paths.ts';

/** Cloudflare says that a new version can take some seconds to reach every place. */
const LIMIT = 2 * 60_000;
const PAUSE = 5_000;
/** A file that takes longer does not answer. */
const PATIENCE = 10_000;

/** The headers of `public/_headers`, with names in small letters. */
export function headersIn(text: string): Record<string, string> {
  const lines = text.split('\n').filter((line) => line.trim() && !line.startsWith('#'));
  const rules = lines.filter((line) => !/^\s/.test(line));
  if (rules.join() !== '/*') throw new Error(`Only one rule, for every file: not ${rules}`);
  return Object.fromEntries(
    lines.slice(1).map((line) => {
      const [name = '', ...value] = line.trim().split(':');
      return [name.toLowerCase(), value.join(':').trim()];
    }),
  );
}

/** What is not the same online, in words. */
export async function differences(
  folder: string,
  address: string,
  patience = PATIENCE,
): Promise<string[]> {
  const headers = Object.entries(headersIn(readFileSync(join(folder, '_headers'), 'utf8')));
  const paths = pathsIn(folder).filter((path) => path !== '/_headers');
  const found = await Promise.all(
    paths.map(async (file) => {
      // Cloudflare leaves out `index` and `.html`.
      const path = file.replace(/(index)?\.html$/, '');
      try {
        const answer = await fetch(new URL(path, address), {
          redirect: 'manual',
          signal: AbortSignal.timeout(patience),
        });
        if (answer.status !== 200) return [`${path} gives ${answer.status}`];
        const isSame = readFileSync(join(folder, file)).equals(
          Buffer.from(await answer.arrayBuffer()),
        );
        const others = headers.filter(([name, value]) => answer.headers.get(name) !== value);
        return [
          ...(isSame ? [] : [`${path} is another file`]),
          ...others.map(([name]) => `${path} has another ${name}`),
        ];
      } catch {
        return [`${path} does not answer`];
      }
    }),
  );
  return found.flat();
}

/** If `wrangler.jsonc` says that there are rooms. */
export function roomsAreOn(settings: string): boolean {
  const { vars } = JSON.parse(settings.replace(/^\s*\/\/.*$/gm, ''));
  if (vars?.ROOMS !== 'on' && vars?.ROOMS !== 'off')
    throw new Error('`ROOMS` has to be "on" or "off"');
  return vars.ROOMS === 'on';
}

/** What is not right in what our own code answers, in words. */
export async function roomDifferences(
  folder: string,
  address: string,
  isOn: boolean,
  patience = PATIENCE,
): Promise<string[]> {
  const headers = Object.entries(headersIn(readFileSync(join(folder, '_headers'), 'utf8')));
  const look = async (
    path: string,
    status: number,
    check: (answer: Response) => string[] | Promise<string[]>,
  ) => {
    try {
      const signal = AbortSignal.timeout(patience);
      const answer = await fetch(new URL(path, address), { redirect: 'manual', signal });
      if (answer.status !== status) return [`${path} gives ${answer.status}, not ${status}`];
      return await check(answer);
    } catch {
      return [`${path} does not answer`];
    }
  };
  const withHeaders = (path: string) => (answer: Response) =>
    headers
      .filter(([name, value]) => answer.headers.get(name) !== value)
      .map(([name]) => `${path} has another ${name}`);
  const withProtocol = async (answer: Response) => {
    const protocol = protocolOf(await answer.json().catch(() => null));
    return protocol === PROTOCOL ? [] : ['/rooms/hello speaks another protocol'];
  };
  const found = [
    await look('/nothing', 404, withHeaders('/nothing')),
    isOn
      ? await look('/rooms/hello', 200, withProtocol)
      : await look('/rooms/hello', 404, withHeaders('/rooms/hello')),
  ];
  return found.flat();
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Looks again until there are no differences, or the time is over. Gives those that are left then. */
export async function waitFor(
  look: () => Promise<string[]>,
  now: () => number = Date.now,
  pause: (ms: number) => Promise<void> = sleep,
): Promise<string[]> {
  const end = now() + LIMIT;
  for (;;) {
    const found = await look();
    if (found.length === 0 || now() + PAUSE > end) return found;
    await pause(PAUSE);
  }
}

if (import.meta.main) {
  const { homepage } = JSON.parse(readFileSync('package.json', 'utf8'));
  const address = process.argv[2] ?? homepage;
  const isOn = roomsAreOn(readFileSync('wrangler.jsonc', 'utf8'));
  const found = await waitFor(async () => [
    ...(await differences('dist', address)),
    ...(await roomDifferences('dist', address, isOn)),
  ]);
  console.log(found.length === 0 ? 'Online is exactly what was built.' : found.join('\n'));
  process.exitCode = found.length === 0 ? 0 : 1;
}
