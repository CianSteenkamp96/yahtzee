import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { COMMANDS, publicLines, run } from './publish.ts';

test('only lines that are known to be safe come in the public log', () => {
  const output = [
    ' ⛅️ wrangler 4.177.0',
    'Getting User settings for someone@example.com',
    '🌀 Building list of assets...',
    '✨ Success! Uploaded 3 files (12 already uploaded) (1.20 sec)',
    'Total Upload: 0.31 KiB / gzip: 0.22 KiB',
    'Uploaded yahtzee (4.20 sec)',
    'Deployed yahtzee triggers (0.31 sec)',
    '  https://yahtzee.burnpile.workers.dev',
    'Current Version ID: 0f0e0d0c-1111-2222-3333-444455556666',
  ].join('\n');
  expect(publicLines(output)).toEqual([
    'Uploaded 3 files',
    'Current Version ID: 0f0e0d0c-1111-2222-3333-444455556666',
  ]);
});

test('a failure tells its code, and never who it was or what was asked', () => {
  const output = `
    \u001b[31m✘ \u001b[41;31m[ERROR]\u001b[0m A request to the Cloudflare API (/accounts/0123456789abcdef/workers/scripts/yahtzee) failed.
    Authentication error [code: 10000]
    Current Version ID: none of someone@example.com
    📎 It looks like you are authenticating Wrangler via a custom API token set in an environment variable.
    👋 You are logged in with an API Token, unable to retrieve email for user.
    │ Someone@example.com's Account │ 0123456789abcdef │
    Ann's Account: no access [code: 9109] someone@example.com`;
  expect(publicLines(output)).toEqual([
    'Cloudflare gives code 10000',
    'Cloudflare gives code 9109',
  ]);
});

test('a command that fails stops the run, and shows nothing else', async () => {
  const shown: string[] = [];
  const code = "console.log('someone@example.com'); console.error('no [code: 7]'); process.exit(3)";
  expect(await run(process.execPath, ['-e', code], (line) => shown.push(line))).toBe(3);
  expect(shown).toEqual(['Cloudflare gives code 7']);
});

test('the commands are only publishing and going back', () => {
  expect(Object.keys(COMMANDS)).toEqual(['deploy', 'back']);
});

const workflows = readdirSync('.github/workflows').map((file) => ({
  file,
  text: readFileSync(`.github/workflows/${file}`, 'utf8'),
}));
const textOf = (name: string) => workflows.find(({ file }) => file === name)?.text ?? '';
/** The part of a list or a map that starts at each match, until the next one. */
const partsOf = (text: string, start: RegExp) => text.split(start).slice(1);

test('the key is only in the two steps of the publish job that need it', () => {
  const withKey = workflows.filter(({ text }) => /secrets[.[]/.test(text)).map(({ file }) => file);
  expect(withKey).toEqual(['publish.yml']);
  for (const { text } of workflows) expect(text).not.toMatch(/secrets:\s*inherit/);
  const [checks = '', publish = '', ...more] = partsOf(textOf('publish.yml'), /^ {2}\w+:\n/m).slice(
    -2,
  );
  expect(more).toEqual([]);
  expect(checks).not.toContain('secrets');
  const steps = partsOf(publish, /^ {6}- /m);
  const keyed = steps.filter((step) => step.includes('secrets.CLOUDFLARE_API_TOKEN'));
  expect(keyed.map((step) => /run: (.*)/.exec(step)?.[1])).toEqual([
    'node scripts/publish.ts deploy',
    'node scripts/publish.ts back',
  ]);
  expect(publish.split(/^ {4}steps:/m)[0]).not.toContain('secrets');
});

test('the publish job works only on main, after the checks, with the tools of the lock file', () => {
  const text = textOf('publish.yml');
  const publish = text.slice(text.indexOf('\n  publish:'));
  expect(text).toMatch(/^on:\n {2}workflow_dispatch:\n\n/m);
  expect(text).toMatch(/^permissions:\n {2}contents: read\n\n/m);
  expect(text).toMatch(/^concurrency:\n {2}group: publish\n {2}cancel-in-progress: false\n/m);
  expect(text.match(/if: github\.ref == 'refs\/heads\/main'/g)).toHaveLength(2);
  expect(publish).toMatch(/^ {4}needs: checks$/m);
  expect(publish).toMatch(/^ {4}environment: web$/m);
  expect(publish).toContain('npm ci --ignore-scripts');
  expect(publish).toContain('package-manager-cache: false');
  expect(publish).not.toMatch(/npx|npm run|cache: npm/);
});

test('what is online is compared, and goes back only after a failure behind publishing', () => {
  const text = textOf('publish.yml');
  const steps = partsOf(text.slice(text.indexOf('\n  publish:')), /^ {6}- /m);
  expect(steps.flatMap((step) => /run: (.*)/.exec(step)?.[1] ?? [])).toEqual([
    'npm ci --ignore-scripts --no-audit --no-fund',
    'node scripts/publish.ts deploy',
    'node scripts/online.ts',
    'node scripts/publish.ts back',
  ]);
  const [deploy, compare, back] = steps.slice(-3);
  expect(deploy).toMatch(/^ {8}id: deploy$/m);
  expect(compare).toMatch(/^name: .*\n {8}run: .*\n$/);
  expect(back).toMatch(/^ {8}if: failure\(\) && steps\.deploy\.outcome == 'success'$/m);
  // Nothing else has a condition, except that both jobs are only for main.
  expect(text.match(/\bif:/g)).toHaveLength(3);
  expect(text).not.toContain('continue-on-error');
});

test('the files that go online are those of the browser tests, kept before a test can change them', () => {
  const ci = textOf('ci.yml');
  const browser = /\n {2}browser:\n[\s\S]*?(?=\n\n {2}\w)/.exec(ci)?.[0] ?? '';
  const steps = partsOf(browser, /^ {6}- /m);
  expect(steps.map((step) => /(?:run|uses): ([^@\n]*)/.exec(step)?.[1])).toEqual([
    'actions/checkout',
    'actions/setup-node',
    'npm ci --ignore-scripts --no-audit --no-fund',
    'npm run build',
    'actions/upload-artifact',
    'npx playwright install --with-deps --only-shell chromium webkit firefox',
    'npm run test:e2e',
    'actions/upload-artifact',
  ]);
  // Without this, nothing would try Safari's engine and Firefox, and nobody would notice.
  expect(steps[6]).toMatch(/^ {8}env: \{ E2E_ENGINES: 1 \}$/m);
  expect(steps[4]).toMatch(/^ {8}if: inputs\.keep-app$/m);
  expect(steps[4]).toMatch(/^ {8}with: \{ name: app, path: dist, if-no-files-found: error \}$/m);
  expect(textOf('publish.yml')).toMatch(/^ {4}with: \{ keep-app: true \}$/m);
  const gets = partsOf(textOf('publish.yml'), /actions\/download-artifact/);
  expect(gets).toHaveLength(1);
  expect(gets[0]).toMatch(/^@.*\n {8}with: \{ name: app, path: dist \}\n/);
});

test('publishing may do no more here than read', () => {
  for (const name of ['ci.yml', 'publish.yml']) {
    expect(textOf(name).match(/permissions:.*\n.*\n.*/g)).toEqual([
      'permissions:\n  contents: read\n',
    ]);
  }
});

test('every action is pinned to a commit', () => {
  for (const { file, text } of workflows) {
    for (const [, action] of text.matchAll(/uses: (\S+)/g)) {
      if (!action?.startsWith('./'))
        expect([file, action]).toEqual([file, expect.stringMatching(/@[0-9a-f]{40}$/)]);
    }
  }
});

test('the wrangler settings put only the built app online', () => {
  const settings = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  expect(settings).toMatchObject({
    name: 'yahtzee',
    assets: { directory: './dist' },
    preview_urls: false,
    send_metrics: false,
  });
  // Where the check after publishing looks. Games in the browser belong to this address, so it does not change by accident.
  const { homepage } = JSON.parse(readFileSync('package.json', 'utf8'));
  expect(homepage).toBe('https://yahtzee.burnpile.workers.dev');
  expect(settings.account_id).toBeUndefined();
  expect(existsSync(COMMANDS.deploy[0])).toBe(true);
});
