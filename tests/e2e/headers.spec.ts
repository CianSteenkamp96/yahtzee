import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { headersIn } from '../../scripts/online.ts';
import { button, chooseTheme, startWith } from './known-dice.ts';

/** What Cloudflare sends with the built app, and if the app can live with it. See decision 0013. */

const HEADERS = headersIn(readFileSync('dist/_headers', 'utf8'));

test('every answer has the security headers, also when there is nothing', async ({ request }) => {
  expect(HEADERS['content-security-policy']).toMatch(/^default-src 'none'; /);
  expect(HEADERS['content-security-policy']).not.toMatch(/unsafe|https?:|\*/);
  for (const path of ['/', '/sw.js', '/manifest.webmanifest', '/icon.svg', '/nothing']) {
    const answer = await request.get(path);
    expect(answer.status()).toBe(path === '/nothing' ? 404 : 200);
    expect(answer.headers()).toMatchObject(HEADERS);
    // A file that is missing for a moment must not stay missing.
    expect(answer.headers()['cache-control'] ?? '').not.toMatch(/immutable|max-age=[1-9]/);
  }
});

test('the whole app works under them, and asks nothing of other websites', async ({
  page,
  context,
}) => {
  const problems: string[] = [];
  const origins = new Set<string>();
  page.on('console', (message) => {
    if (message.type() === 'error' || message.text().startsWith('CSP'))
      problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  context.on('request', (request) => origins.add(new URL(request.url()).origin));
  await page.addInitScript(() => {
    addEventListener('securitypolicyviolation', ({ violatedDirective, blockedURI }) =>
      console.log('CSP', violatedDirective, blockedURI.slice(0, 80)),
    );
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  const choices = await page.getByRole('radio').all();
  expect(choices.length).toBeGreaterThan(25);
  // Every theme, and with the last of them every colour, material and sound.
  for (const choice of choices) await choice.check({ force: true });
  const fonts = await page.evaluate(() =>
    Promise.all([...document.fonts].map(async (font) => (await font.load()).status)),
  );
  expect(fonts.length).toBeGreaterThan(5);
  expect(new Set(fonts)).toEqual(new Set(['loaded']));
  await page.getByRole('button', { name: 'About' }).click();
  await page.goBack();
  await page.goBack();
  await startWith(page, { bots: 1 });
  for (const theme of ['Ember', 'Felt']) {
    await chooseTheme(page, theme);
    await button(page, /^Roll/).click();
    await expect(button(page, /^Roll/)).toBeVisible();
  }
  const address = new URL(page.url()).origin;
  expect({ problems, origins: [...origins] }).toEqual({ problems: [], origins: [address] });
});

test('nothing is drawn before the theme is known', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('settings', '{"theme":"night"}'));
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/*.js', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForTimeout(1000);
  const drawn = () => page.evaluate(() => performance.getEntriesByType('paint').length);
  expect(await drawn()).toBe(0);
  release();
  await expect(page.locator('.app')).toHaveCSS('background-color', 'rgb(19, 21, 23)');
  await expect.poll(drawn).toBeGreaterThan(0);
  await context.close();
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`an app that does not start says so after a while, with motion ${reducedMotion}`, async ({
    browser,
    baseURL,
  }, info) => {
    const { viewport } = info.project.use;
    const context = await browser.newContext({
      baseURL,
      viewport: viewport ?? null,
      reducedMotion,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.route('**/*.js', (route) => route.abort());
    await page.goto('/');
    const text = page.getByRole('heading', { name: 'The app did not start' });
    /** Puts the wait at this moment, so the test does not depend on how busy the computer is. */
    const after = (ms: number) =>
      page.locator('#not-started').evaluate((element, time) => {
        const [wait] = element.getAnimations();
        wait?.pause();
        if (wait) wait.currentTime = time;
        return wait?.effect?.getComputedTiming().duration;
      }, ms);
    expect(await after(4900)).toBe(5000);
    await expect(text).toBeHidden();
    await after(5000);
    await expect(text).toBeVisible();
    await context.close();
  });
}

test('in a tab of an iPhone the start says where games are safe, before the first game', async ({
  page,
}) => {
  const advice = page.getByText('Add to Home Screen');
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
  await expect(advice).toBeHidden();
  await page.addInitScript(() => Object.assign(navigator, { standalone: false }));
  await page.reload();
  await expect(advice).toBeVisible();
  await startWith(page, {});
  await expect(button(page, 'Roll')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: /^Go on/ })).toBeVisible();
  await expect(advice).toBeHidden();
});
