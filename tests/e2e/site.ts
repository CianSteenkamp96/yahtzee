import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { writeWorker } from '../../scripts/offline.ts';
import { headersIn } from '../../scripts/online.ts';

const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

/** The built app on an address of its own, where a test decides which version is online and what fails. */
export async function startSite() {
  const folder = mkdtempSync(join(tmpdir(), 'site-'));
  const site = {
    address: '',
    /** The version that is online. */
    online: 'dist',
    /** Another version for one path, as in the middle of putting one online. */
    mixed: {} as Record<string, string>,
    isDown: false,
    /** How many more files it gives before it stops answering. */
    left: Number.POSITIVE_INFINITY,
    asked: [] as string[],
    /** What a path waits for. */
    held: {} as Record<string, Promise<unknown>>,
    /** A version of the app that says its name in `data-version`, after running `code`. */
    async make(name: string, code = '') {
      const version = join(folder, name);
      cpSync('dist', version, { recursive: true });
      const assets = join(version, 'assets');
      const script = readdirSync(assets).find((file) => /^index-.*\.js$/.test(file)) ?? '';
      const text = readFileSync(join(assets, script), 'utf8');
      const renamed = script.replace('index-', `index-${name}-`);
      renameSync(join(assets, script), join(assets, renamed));
      const mark = `document.documentElement.dataset.version = '${name}';`;
      writeFileSync(join(assets, renamed), `${code}\n${mark}\n${text}`);
      const page = join(version, 'index.html');
      writeFileSync(page, readFileSync(page, 'utf8').replace(script, renamed));
      await writeWorker(version);
      return version;
    },
    stop() {
      server.closeAllConnections();
      server.close();
      rmSync(folder, { recursive: true, force: true });
    },
  };
  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? '/', 'http://site').pathname;
    site.asked.push(path);
    if (site.isDown || (path !== '/' && path !== '/sw.js' && --site.left < 0)) {
      return response.destroy();
    }
    await site.held[path];
    const version = site.mixed[path] ?? site.online;
    const file = join(version, path === '/' ? 'index.html' : path);
    const headers = headersIn(readFileSync(join(version, '_headers'), 'utf8'));
    if (!existsSync(file) || path === '/_headers') return response.writeHead(404, headers).end();
    response
      .writeHead(200, {
        ...headers,
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'public, max-age=0, must-revalidate',
      })
      .end(readFileSync(file));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  site.address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  return site;
}

export type Site = Awaited<ReturnType<typeof startSite>>;
