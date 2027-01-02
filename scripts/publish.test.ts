import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import playwright from '../playwright.config.ts';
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
/** The jobs of `publish.yml`, by their names. */
const jobs = (): Record<string, string> =>
  Object.fromEntries(
    partsOf(partsOf(textOf('publish.yml'), /^jobs:\n/m)[0] ?? '', /^ {2}(?=\w+:\n)/m).map((job) => [
      job.split(':')[0] ?? '',
      job,
    ]),
  );
const stepsOf = (job = '') => partsOf(job, /^ {6}- /m);
const runsOf = (steps: readonly string[]) =>
  steps.flatMap((step) => /run: (.*)/.exec(step)?.[1] ?? []);

test('the key is only in the three steps that need it', () => {
  const withKey = workflows.filter(({ text }) => /secrets[.[]/.test(text)).map(({ file }) => file);
  expect(withKey).toEqual(['publish.yml']);
  for (const { text } of workflows) expect(text).not.toMatch(/secrets:\s*inherit/);
  expect(Object.keys(jobs())).toEqual(['checks', 'publish', 'back']);
  const withTheKey = Object.values(jobs()).map((job) => {
    expect(job.split(/^ {4}steps:/m)[0]).not.toContain('secrets');
    return runsOf(stepsOf(job).filter((step) => step.includes('secrets.')));
  });
  expect(withTheKey).toEqual([
    [],
    ['node scripts/publish.ts deploy', 'node scripts/publish.ts back'],
    ['node scripts/publish.ts back'],
  ]);
});

test('both jobs with the key work only on main, with the tools of the lock file', () => {
  const text = textOf('publish.yml');
  expect(text).toMatch(/^permissions:\n {2}contents: read\n\n/m);
  expect(text).toMatch(/^concurrency:\n {2}group: publish\n {2}cancel-in-progress: false\n/m);
  for (const job of [jobs().publish, jobs().back]) {
    expect(job).toMatch(/^ {4}if: github\.ref == 'refs\/heads\/main'/m);
    expect(job).toMatch(/^ {4}environment: web$/m);
    expect(job).toContain('npm ci --ignore-scripts');
    expect(job).toContain('package-manager-cache: false');
    expect(job).not.toMatch(/npx|npm run|cache: npm/);
  }
});

test('nothing is published without the checks', () => {
  const { checks, publish } = jobs();
  expect(checks).toMatch(/^ {4}if: github\.ref == 'refs\/heads\/main' && !inputs\.back$/m);
  // When the checks are skipped or fail, this is too, as long as it says nothing else.
  expect(publish).toMatch(/^ {4}needs: checks$/m);
  expect(publish).toMatch(/^ {4}if: github\.ref == 'refs\/heads\/main'$/m);
  expect(textOf('publish.yml')).not.toMatch(/always\(\)|cancelled\(\)|continue-on-error/);
});

test('what is online is compared, and goes back only after a failure behind publishing', () => {
  const steps = stepsOf(jobs().publish);
  expect(runsOf(steps)).toEqual([
    'npm ci --ignore-scripts --no-audit --no-fund',
    'node scripts/publish.ts deploy',
    'node scripts/online.ts',
    'node scripts/publish.ts back',
  ]);
  const [deploy, compare, back] = steps.slice(-3);
  expect(deploy).toMatch(/^ {8}id: deploy$/m);
  expect(compare).toMatch(/^name: .*\n {8}run: .*\n$/);
  expect(back).toMatch(/^ {8}if: failure\(\) && steps\.deploy\.outcome == 'success'$/m);
  // Nothing else has a condition, except the three jobs.
  expect(textOf('publish.yml').match(/\bif:/g)).toHaveLength(4);
});

test('going back happens only when someone asks for it, and does nothing else', () => {
  const text = textOf('publish.yml');
  expect(text).toMatch(
    /^on:\n {2}workflow_dispatch:\n {4}inputs:\n {6}back:\n {8}description: .*\n {8}type: boolean\n {8}default: false\n\n/m,
  );
  const { back } = jobs();
  expect(back).toMatch(/^ {4}if: github\.ref == 'refs\/heads\/main' && inputs\.back$/m);
  expect(back).not.toContain('needs:');
  expect(runsOf(stepsOf(back))).toEqual([
    'npm ci --ignore-scripts --no-audit --no-fund',
    'node scripts/publish.ts back',
  ]);
  // What someone typed never gets into a command.
  expect(text.match(/.*inputs.*/g)?.every((line) => /^ {4}(if:|inputs:)/.test(line))).toBe(true);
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

/** The settings of the Worker, without their comments. */
const settings = JSON.parse(readFileSync('wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, ''));

test('the wrangler settings put only the built app and the rooms online', () => {
  expect(settings).toMatchObject({
    name: 'yahtzee',
    main: './src/server/index.ts',
    assets: { directory: './dist', binding: 'ASSETS' },
    preview_urls: false,
    send_metrics: false,
  });
  // Files come before our code. So a mistake in it cannot take the app away.
  expect(settings.assets.run_worker_first).toBeUndefined();
  // Where the check after publishing looks. Games in the browser belong to this address, so it does not change by accident.
  const { homepage } = JSON.parse(readFileSync('package.json', 'utf8'));
  expect(homepage).toBe('https://yahtzee.burnpile.workers.dev');
  expect(settings.account_id).toBeUndefined();
  // A command in here would run in the step that has the key.
  expect(settings.build).toBeUndefined();
  expect(existsSync(COMMANDS.deploy[0])).toBe(true);
});

test('the rooms have a storage that the free plan has, and nobody logs what people do', () => {
  // Cloudflare never goes back past a change here.
  expect(settings.exports).toEqual({ Room: { type: 'durable-object', storage: 'sqlite' } });
  expect(settings.migrations).toBeUndefined();
  expect(settings.durable_objects.bindings).toEqual([{ name: 'ROOM', class_name: 'Room' }]);
  expect(settings.observability).toEqual({ enabled: false });
});

test('the browser tests choose the switch of the rooms themselves', () => {
  // Else they fail when `wrangler.jsonc` says "off", and then "off" can never be published.
  const servers = [playwright.webServer ?? []].flat().map(({ command }) => command);
  const switches = servers
    .filter((command) => command.includes('wrangler'))
    .map((command) => /--var (ROOMS:\w+)/.exec(command)?.[1]);
  expect(switches).toEqual(['ROOMS:on', 'ROOMS:off']);
});
