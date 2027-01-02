import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { later, TRIALS } from '../../scripts/android/trials.ts';
import { button, chooseTheme, startWith } from '../e2e/known-dice.ts';
import * as phone from './phone.ts';
import * as site from './site.ts';

/**
 * How the app gets new versions, and goes back from a bad one. What decides is tested in `android/app/src/test/`. This is the
 * whole way: a real site, a real download, and Android's own question.
 */

const APK = 'android/app/build/outputs/apk/trial/app-trial.apk';
const NEWER = 'newer/app-trial.apk';
/** How long a version may take to be ready, and some time for a slow computer. */
const WAIT = 100_000;
let id = '';

test.beforeEach(async () => {
  test.setTimeout(420_000);
  await phone.isOn();
  phone.resetDate();
  await site.openSite();
  id = phone.install(APK);
});

// biome-ignore lint/correctness/noEmptyPattern: Playwright reads what a test wants from this.
test.afterEach(async ({}, info) => {
  if (info.status === info.expectedStatus) return;
  await info.attach('screen', { body: phone.picture(), contentType: 'image/png' });
});

/** All that someone would miss: the game that is on, the finished ones, and the settings. */
const kept = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{
        game: { version: number };
        finished: unknown[];
        settings: { settings: string };
      }>((resolve) => {
        const request = indexedDB.open('games');
        request.onsuccess = () => {
          const database = request.result;
          const from = database.transaction(['current', 'finished']);
          const game = from.objectStore('current').get('game');
          const finished = from.objectStore('finished').getAll();
          from.oncomplete = () => {
            database.close();
            resolve({
              game: game.result,
              finished: finished.result,
              settings: { ...localStorage } as unknown as { settings: string },
            });
          };
        };
      }),
  );

/** A phone on which someone played: a finished game, a game in round 2, and a theme of their own. */
async function play(page: Page) {
  const finished = JSON.parse(readFileSync('src/session/version-1-finished.json', 'utf8'));
  await page.evaluate(
    (game) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.open('games');
        request.onsuccess = () => {
          const change = request.result.transaction('finished', 'readwrite');
          change.objectStore('finished').put(game);
          change.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      }),
    finished,
  );
  await chooseTheme(page, 'wine');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Long', exact: true }).check();
  await page.getByRole('button', { name: 'Back' }).click();
  await startWith(page, {});
  await button(page, 'Roll').click();
  await button(page, /^Chance, worth/).click();
  await button(page, /^Score/).click();
  await expect(page.getByText('Round 2 of 13').first()).toBeVisible();
  phone.pressBack();
  await expect(page.getByRole('button', { name: /^Go on/ })).toBeVisible();
  const all = await kept(page);
  expect(all.finished).toHaveLength(1);
  expect(JSON.parse(all.settings.settings)).toMatchObject({ theme: 'wine', rollLength: 'long' });
  return all;
}

/** A file that only the second copy has. It can not come back and nobody can make it again, so this shows that it stayed. */
const ONLY_COPIED = { name: 'damaged', text: '{"version":1,"id":"dam' };
async function addToCopy(page: Page) {
  expect(await phone.askFiles(page, 'add', { games: [ONLY_COPIED] })).toEqual({ failed: [] });
}
async function expectCopy(page: Page) {
  await expect
    .poll(() => phone.gamesOf(id).sort())
    .toEqual([`${ONLY_COPIED.name}.json`, 'id-1.json']);
  expect(await phone.textsOf(page, [ONLY_COPIED.name])).toEqual([ONLY_COPIED.text]);
}

async function about(page: Page) {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'About' }).click();
  await expect(page.getByRole('heading', { name: 'About', level: 1 })).toBeVisible();
}
async function toStart(page: Page) {
  phone.pressBack();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  phone.pressBack();
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
}
/** Looks in About, and gives the page that says the version. */
async function expectVersion(page: Page, version: string) {
  await about(page);
  await expect(page.getByText(`Version ${version}`, { exact: false }).first()).toBeVisible();
  await toStart(page);
}
/** Asks for a new version, and waits for the answer to this and not to something before. `asked`: what it wants from the site. */
async function search(page: Page, answer: string, asked: string[] = ['latest', 'web']) {
  await about(page);
  const news = page.locator('.new-version [role=status]');
  await news.evaluate((element) => {
    const said: (string | null)[] = [];
    Object.assign(window, { said });
    new MutationObserver(() => said.push(element.textContent)).observe(element, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  site.asked();
  await page.getByRole('button', { name: 'Look for a new version' }).click();
  const said = () => page.evaluate(() => (window as unknown as { said: string[] }).said);
  await expect.poll(said).toEqual(['Looking…', expect.stringContaining(answer)]);
  expect(site.asked()).toEqual(asked);
  await toStart(page);
}
async function again() {
  phone.kill(id);
  return phone.openApp(id);
}
/** Waits until Android installed this version, and opens it. */
async function installed(version: string) {
  await expect.poll(() => phone.versionCode(id), { timeout: 60_000 }).toBe(codeOf(version));
  // Android 14 is not ready then: it ends the app once more, or a tap on the icon does nothing yet.
  await expect
    .poll(() => {
      phone.start(id);
      return phone.hasPage(id);
    })
    .toBe(true);
  return phone.openApp(id);
}
const news = 'There is a new version.';
/** Waits from the outside until the last version that worked is there again. */
async function wentBack(from: string) {
  await expect.poll(phone.text, { timeout: WAIT }).toContain(`Version ${from} did not start`);
  return phone.pageOf(id);
}

test('it finds a new version by itself and uses it after a restart, never in a game', async () => {
  let page = await phone.openApp(id);
  const before = await play(page);
  await addToCopy(page);
  phone.kill(id);
  site.publish({ more: 1 });
  page = await phone.openApp(id);
  await expect(page.getByText(news)).toBeVisible();
  await page.getByRole('button', { name: /^Go on/ }).click();
  await button(page, 'Roll').click();
  await expect(button(page, /^Ones, worth/)).toBeVisible();
  // It is not even offered here, and leaving the app for a moment changes nothing.
  await expect(page.getByText(news)).toBeHidden();
  phone.shell('input keyevent KEYCODE_HOME');
  await expect.poll(() => phone.isInFront(id)).toBe(false);
  page = await phone.openApp(id);
  await expect(button(page, /^Ones, worth/)).toBeVisible();
  phone.pressBack();
  await expectVersion(page, later(0));
  const then = await kept(page);
  expect(then.finished).toEqual(before.finished);

  page = await again();
  await expectVersion(page, later(1));
  expect(await kept(page)).toEqual(then);
  await expectCopy(page);
  await expect(page.getByText(news)).toBeHidden();
  await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(page.getByText(/^Highest/).first()).toBeVisible();
  await phone.restart();
  site.connect();
  page = await phone.openApp(id);
  await expectVersion(page, later(1));
  expect(await kept(page)).toEqual(then);

  // The button uses it at once.
  await search(page, 'You have the newest version.', ['latest']);
  site.publish({ more: 2 });
  await search(page, `Version ${later(2)} is here. You can use it from the start.`);
  await page.getByRole('button', { name: 'Restart now' }).click();
  page = await phone.pageOf(id);
  await expectVersion(page, later(2));
  expect(await kept(page)).toEqual(then);
});

test('a new Android side comes through the question of Android itself, and "No" does no harm', async () => {
  let page = await phone.openApp(id);
  const before = await play(page);
  phone.kill(id);
  site.publish({ more: 5, apk: NEWER });
  page = await phone.openApp(id);
  await expect(page.getByText(/^There is a new version. First let this app/)).toBeVisible();
  await page.getByRole('button', { name: 'Allow updates' }).click();
  // Someone who does not want that can come back later.
  await expect.poll(() => phone.isInFront(id)).toBe(false);
  phone.pressBack();
  await page.getByRole('button', { name: 'Allow updates' }).click();
  await phone.tap();
  phone.pressBack();
  page = await phone.openApp(id);

  await page.getByRole('button', { name: 'Update', exact: true }).click();
  await phone.tap('Cancel');
  await expect(page.getByText(/^Not updated/)).toBeVisible();
  // For us, if this ever goes wrong on someone's phone.
  expect(phone.warnings()).toMatch(/Android did not install it: 3\b/);
  expect(phone.versionCode(id)).toBe(codeOf(later(0)));
  await page.getByRole('button', { name: 'Update', exact: true }).click();
  await phone.tap('Update');
  page = await installed(later(5));
  await expectVersion(page, later(5));
  expect(await kept(page)).toEqual(before);
  await search(page, 'You have the newest version.', ['latest']);
});

test('an APK that can not be installed is not offered for ever, and comes in again after a search', async () => {
  let page = await phone.openApp(id);
  site.publish({ more: 5, apk: NEWER });
  await search(page, `Version ${later(5)} is here.`, ['latest', 'apk']);
  phone.allowInstalling(id);
  const name = `app-${codeOf(later(5))}.apk`;
  expect(phone.filesOf(id)).toContain(name);
  // Something on the phone damaged it while it waited.
  phone.shell(`su 0 sh -c 'echo nonsense > /data/user/0/${id}/no_backup/versions/${name}'`);
  page = await again();
  await page.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(page.getByText(/^Android did not install the new version/)).toBeVisible();
  expect(phone.filesOf(id)).not.toContain(name);
  await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeHidden();

  await search(page, `Version ${later(5)} is here.`, ['latest', 'apk']);
  await page.getByRole('button', { name: 'Update', exact: true }).click();
  await phone.tap('Update');
  page = await installed(later(5));
  await expectVersion(page, later(5));
});

const codeOf = (version: string) =>
  version.split('.').reduce((code, part) => code * 1000 + Number(part), 0);

test('what is not ours, older or not whole is refused, and the app goes on', async () => {
  let page = await phone.openApp(id);
  const before = await play(page);
  const notRight = 'The new version is not right';
  const notThere = 'Could not look.';

  await search(page, notThere, ['latest']);
  site.publish({ more: 1, key: 'other' });
  await search(page, notRight, ['latest']);
  site.publish({ more: 1, isSpoiled: true });
  await search(page, notRight);
  site.publish({ more: 5, apk: 'newer/other-key.apk' });
  await search(page, notRight, ['latest', 'apk']);
  // Our file, but another version than the list says.
  site.publish({ more: 4, apk: NEWER });
  await search(page, notRight, ['latest', 'apk']);
  for (const more of [0, -1]) {
    site.publish({ more });
    await search(page, 'You have the newest version.', ['latest']);
  }

  site.publish({ more: 1 });
  site.setSite('cut', true);
  await search(page, notThere);
  site.setSite('cut', false);
  site.setSite('elsewhere', true);
  await search(page, notThere, ['latest']);
  site.setSite('elsewhere', false);
  site.connect(false);
  // Afresh, because the connection of just now is still open.
  page = await again();
  await search(page, notThere, []);
  site.connect();
  phone.setDate('010100002001');
  await search(page, notThere, []);
  phone.resetDate();

  await expect(page.getByText(news)).toBeHidden();
  page = await again();
  await expectVersion(page, later(0));
  expect(await kept(page)).toEqual(before);
  // With the lost update key replaced by the one of the app, it still comes in.
  site.publish({ more: 1, key: 'app' });
  await search(page, `Version ${later(1)} is here.`);
  page = await again();
  await expectVersion(page, later(1));
  expect(await kept(page)).toEqual(before);
});

test('a version that never starts goes back by itself, and a repair comes in without help', async () => {
  let page = await phone.openApp(id);
  const before = await play(page);
  await addToCopy(page);
  site.publish({ more: 1, fault: 'never starts' });
  await search(page, `Version ${later(1)} is here.`);
  phone.kill(id);
  for (let times = 0; times < 2; times++) {
    phone.start(id);
    page = await wentBack(later(1));
    await expectVersion(page, later(0));
    expect(await kept(page)).toEqual(before);
    await expectCopy(page);
    phone.kill(id);
  }
  page = await phone.openApp(id);
  await expectVersion(page, later(0));

  // Nothing in the broken version helps: Java looks by itself.
  site.publish({ more: 2 });
  await search(page, `Version ${later(2)} is here.`);
  page = await again();
  await expectVersion(page, later(2));
  expect(await kept(page)).toEqual(before);
});

test('a second copy that hangs never keeps a new version from being ready', async () => {
  let page = await phone.openApp(id);
  const before = await play(page);
  site.publish({ more: 1 });
  await search(page, `Version ${later(1)} is here.`);
  phone.kill(id);
  // Writing to a pipe that nobody reads waits for ever.
  const games = `/data/user/0/${id}/no_backup/games`;
  phone.shell(
    `su 0 sh -c 'mkdir -p ${games}; mkfifo ${games}/id-1.new; chown -R $(stat -c %u:%g ${games}/..) ${games}; chcon -R $(stat -c %C ${games}/..) ${games}'`,
  );
  page = await phone.openApp(id);
  await expectVersion(page, later(1));
  await expect.poll(() => phone.versionsOf(id)).toEqual([`${codeOf(later(1))}`]);
  expect(phone.isReady(id, codeOf(later(1)))).toBe(true);
  // The page and Java still talk to each other.
  await search(page, 'You have the newest version.', ['latest']);
  await page.getByRole('button', { name: 'Statistics' }).click();
  await expect(page.getByText(/^Highest/).first()).toBeVisible();
  expect(phone.gamesOf(id)).toEqual(['id-1.new']);
  expect(await kept(page)).toEqual(before);

  phone.shell(`su 0 rm ${games}/id-1.new`);
  page = await again();
  await expect.poll(() => phone.gamesOf(id)).toEqual(['id-1.json']);
});

test('a version that stops the app goes back after two times, and one whose page crashes does so at once', async () => {
  let page = await phone.openApp(id);
  const before = await play(page);
  site.publish({ more: 1, fault: 'never starts' });
  await search(page, `Version ${later(1)} is here.`);
  for (let times = 0; times < 2; times++) {
    phone.kill(id);
    phone.start(id);
    await expect.poll(() => phone.hasPage(id)).toBe(true);
  }
  page = await again();
  await expect(page.getByText(`Version ${later(1)} did not start.`)).toBeVisible();
  await expectVersion(page, later(0));
  expect(await kept(page)).toEqual(before);

  site.publish({ more: 2, fault: 'never starts' });
  await search(page, `Version ${later(2)} is here.`);
  phone.kill(id);
  phone.start(id);
  await expect.poll(() => phone.hasPage(id)).toBe(true);
  await phone.crashPage();
  // Long before the 30 seconds are over.
  const failure = `failed.${codeOf(later(2))}=1`;
  await expect.poll(() => phone.memoryOf(id), { timeout: 10_000 }).toContain(failure);
  page = await wentBack(later(2));
  await expectVersion(page, later(0));
  expect(await kept(page)).toEqual(before);
});

test('a game that a newer version saved before it failed stays, and its repair opens it again', async () => {
  let page = await phone.openApp(id);
  const before = await play(page);
  site.publish({ more: 1, fault: 'new games' });
  await search(page, `Version ${later(1)} is here.`);
  phone.kill(id);
  phone.start(id);
  page = await wentBack(later(1));
  await expect(page.getByText(/^There is a game from a newer version/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Go on/ })).toBeHidden();
  expect(await kept(page)).toEqual({ ...before, game: { ...before.game, version: 2 } });

  site.publish({ more: 2, fault: 'knows new games' });
  await search(page, `Version ${later(2)} is here.`);
  page = await again();
  await expectVersion(page, later(2));
  expect(await kept(page)).toEqual(before);
  await page.getByRole('button', { name: /^Go on/ }).click();
  await expect(page.getByText('Round 2 of 13').first()).toBeVisible();
});

test('an APK put on top by hand keeps everything, and goes back when its page does not start', async () => {
  let page = await phone.openApp(id);
  const before = await play(page);
  // The files of a later version than the APK that someone finds somewhere.
  site.publish({ more: 9 });
  await search(page, `Version ${later(9)} is here.`);
  page = await again();
  await expectVersion(page, later(9));
  phone.installOnTop(join(TRIALS, NEWER));
  page = await phone.openApp(id);
  await expectVersion(page, later(9));
  expect(await kept(page)).toEqual(before);

  site.clearSite();
  id = phone.install(APK);
  page = await phone.openApp(id);
  const other = await play(page);
  phone.installOnTop(join(TRIALS, 'newer/never-starts.apk'));
  phone.start(id);
  page = await wentBack(later(5));
  await expectVersion(page, later(0));
  expect(await kept(page)).toEqual(other);
  // The same version, but a good one.
  phone.installOnTop(join(TRIALS, NEWER));
  page = await phone.openApp(id);
  await expectVersion(page, later(5));
  expect(await kept(page)).toEqual(other);
});

test('after the update key was stolen, an APK with the app key takes the false version away', async () => {
  let page = await phone.openApp(id);
  const before = await play(page);
  site.publish({ more: 900 });
  await search(page, `Version ${later(900)} is here.`);
  page = await again();
  await expectVersion(page, later(900));

  site.publish({ more: 5, apk: NEWER, key: 'app' });
  await search(page, 'You have the newest version.', ['latest']);
  site.publish({ more: 5, apk: NEWER, key: 'app', isReset: true });
  await search(page, `Version ${later(5)} is here.`, ['latest', 'apk']);
  page = await again();
  await expectVersion(page, later(0));
  await page.getByRole('button', { name: 'Allow updates' }).click();
  await phone.tap();
  phone.pressBack();
  page = await phone.openApp(id);
  await page.getByRole('button', { name: 'Update', exact: true }).click();
  await phone.tap('Update');
  page = await installed(later(5));
  await expectVersion(page, later(5));
  expect(await kept(page)).toEqual(before);
});

test('when the folder with versions cannot be read, the app opens and still gets a new one', async () => {
  let page = await phone.openApp(id);
  const before = await play(page);
  const versions = `/data/user/0/${id}/no_backup/versions`;
  phone.kill(id);
  phone.shell(
    `su 0 sh -c 'echo nonsense > ${versions}/memory; chmod 000 ${versions}/* ${versions}'`,
  );
  page = await phone.openApp(id);
  await expectVersion(page, later(0));
  site.publish({ more: 1 });
  await search(page, `Version ${later(1)} is here.`);
  page = await again();
  await expectVersion(page, later(1));
  expect(await kept(page)).toEqual(before);
});

test('a phone whose storage does not work still gets a new version, and keeps its games', async () => {
  let page = await phone.openApp(id);
  const before = await play(page);
  phone.kill(id);
  const games = `$(su 0 find /data/user/0/${id} -type d -name IndexedDB)`;
  phone.shell(`su 0 chmod 000 ${games}`);

  site.publish({ more: 1 });
  page = await phone.openApp(id);
  await expect(page.getByRole('heading', { name: 'Cannot save' })).toBeVisible();
  await page.getByRole('button', { name: 'Restart now' }).click();
  // Also this version cannot save, but that is nothing new.
  await expect.poll(() => phone.versionsOf(id)).toEqual([`${codeOf(later(1))}`]);
  page = await phone.pageOf(id);
  await expect(page.getByRole('heading', { name: 'Cannot save' })).toBeVisible();

  // Nobody can look by hand there. After six hours the app does it.
  site.publish({ more: 2 });
  phone.setDate(phone.shell('date -d @$(($(date +%s) + 25200)) +%m%d%H%M%Y'));
  page = await again();
  await expect.poll(() => phone.versionsOf(id)).toContain(`${codeOf(later(2))}`);
  phone.resetDate();
  phone.shell(`su 0 chmod 700 ${games}`);
  page = await again();
  await expectVersion(page, later(2));
  expect(await kept(page)).toEqual(before);
});
