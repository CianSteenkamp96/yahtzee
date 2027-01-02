import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { devices, expect, test } from '@playwright/test';
import { fillGet } from '../../scripts/get.ts';

/** The page where people get the app. It has to be right on a phone that knows nothing of us yet. */

const IPAD =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const KINDS = [
  { name: 'Android', use: { userAgent: devices['Pixel 7'].userAgent } },
  { name: 'iPhone and iPad', use: { userAgent: devices['iPhone 14'].userAgent } },
  { name: 'iPhone and iPad', use: { userAgent: IPAD, hasTouch: true } },
  { name: 'Laptop', use: { userAgent: IPAD, hasTouch: false } },
  { name: 'Laptop', use: { userAgent: devices['Desktop Chrome'].userAgent } },
];

for (const [index, { name, use }] of KINDS.entries()) {
  test(`${name} comes first on such a device (${index + 1})`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, ...use });
    const page = await context.newPage();
    await page.goto('/get');
    await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(name);
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(4);
    await context.close();
  });
}

test('before the first release it leads to the web app, and nothing else', async ({ page }) => {
  await open(page, false);
  await expect(page.getByText('The Android app is not here yet')).toBeVisible();
  for (const link of await page.getByRole('link').all())
    await expect(link).toHaveAttribute('href', '/');
  await page.getByRole('link', { name: 'Play in the browser' }).click();
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
});

/** The page before or after the first release, whatever the real address is now, with the style of the built one. */
async function open(page: Page, isReleased: boolean) {
  const built = readFileSync('dist/get.html', 'utf8');
  const nameOf = (end: string) =>
    built.match(new RegExp(`/assets/get-[\\w-]+\\.${end}`))?.[0] ?? '';
  const updateAddress = isReleased ? 'https://two.example.com/' : 'https://two.test/';
  const values = { page: 'https://one.example.com', updateAddress };
  const html = fillGet(readFileSync('get.html', 'utf8'), values)
    .replace('/src/ui/get/get.css', nameOf('css'))
    .replace('/src/ui/get/get.ts', nameOf('js'));
  await page.route('**/get', async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: html });
  });
  await page.goto('/get');
}

test('with a release the button gets the newest app', async ({ page }) => {
  await open(page, true);
  const link = page.getByRole('link', { name: 'Get the app' });
  await expect(link).toHaveAttribute('href', 'https://two.example.com/app.apk');
  await expect(page.getByText('not here yet')).toBeHidden();
});

for (const isReleased of [false, true]) {
  test(`every size and the keyboard work, ${isReleased ? 'with' : 'without'} a release`, async ({
    page,
  }, info) => {
    const problems: string[] = [];
    page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
    for (const [width, height] of [
      [360, 640],
      [390, 844],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await open(page, isReleased);
      await expect(page.getByRole('img', { name: 'QR code of this page' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      for (const link of await page.getByRole('link').all()) {
        await page.keyboard.press('Tab');
        await expect(link).toBeFocused();
        expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      }
      const body = await page.screenshot({ fullPage: true });
      await info.attach(`get-${width}-${isReleased}`, { body, contentType: 'image/png' });
    }
    expect(problems).toEqual([]);
  });
}
