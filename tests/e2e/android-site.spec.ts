import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { makeSite, settingsFor } from '../../scripts/android/site.ts';

/** The site with the Android app, on Cloudflare's own server on this computer. So these are its real headers. */
test('the Android site gives its files with the right headers, and never an old list', async ({
  request,
}, info) => {
  test.skip(info.project.name !== 'laptop', 'It is the same for every browser');
  const folder = mkdtempSync(join(tmpdir(), 'android-site-'));
  const file = join(folder, 'file');
  writeFileSync(file, 'something');
  const settings = settingsFor(
    'https://dice.someone.workers.dev/',
    'https://play.someone.workers.dev',
  );
  const names = ['latest', 'app.apk', '2.0.0.apk', '2.0.0.zip'];
  makeSite(join(folder, 'site'), Object.fromEntries(names.map((name) => [name, file])), settings);

  const port = `${Number(process.env.E2E_PORT ?? 4719) + 2000}`;
  const home = join(folder, 'home');
  const server = spawn(
    process.execPath,
    [resolve('node_modules/wrangler/bin/wrangler.js'), 'dev', '--ip', '127.0.0.1', '--port', port],
    {
      cwd: join(folder, 'site'),
      env: { ...process.env, HOME: home, XDG_CONFIG_HOME: home, CI: 'true' },
      stdio: 'ignore',
    },
  );
  try {
    const get = (name: string) =>
      request.get(`http://127.0.0.1:${port}/${name}`, { maxRedirects: 0 });
    await expect
      .poll(
        () =>
          get('latest').then(
            (answer) => answer.status(),
            () => 0,
          ),
        { timeout: 20_000 },
      )
      .toBe(200);
    for (const name of names) {
      const answer = await get(name);
      expect(await answer.text()).toBe('something');
      const headers = answer.headers();
      expect(headers).toMatchObject({
        'x-robots-tag': 'noindex',
        'x-content-type-options': 'nosniff',
      });
      // The two others never change, and may be kept for a moment.
      if (!name.startsWith('2')) expect(headers['cache-control']).toBe('no-store');
      if (name.endsWith('.apk'))
        expect(headers['content-type']).toBe('application/vnd.android.package-archive');
    }
    for (const name of ['', '_headers', 'wrangler.json', '2.0.1.zip'])
      expect((await get(name)).status()).toBe(404);
  } finally {
    server.kill();
    await new Promise((done) => server.once('exit', done));
    rmSync(folder, { recursive: true, force: true });
  }
});
