# 0013: Playing without a connection, new versions, and putting the web app online

## Without a connection

- **A service worker of our own,** `src/platform/service-worker.ts`. A library would add packages and a build step for one list and one store.
- **A version is stored as a whole, or not at all.** The build lists every file with its SHA-256. The worker takes over only when every file is there with the right hash. So half of a new
  version, which can happen for some seconds after publishing, is refused. A first visit that is cut off goes on with what is missing.
- **When the device is full,** it removes what it just added and nothing else. The games need the room more, and the rest can be in use. The app then plays with a connection, and "About" says so.
- **The network is always the way out.** A file that is missing in the store, or a store that fails, is asked from the network. Each opening of the app fills what is missing.
- **It touches nothing else:** only stores that start with `app-`, and only files on its list. Games and settings are not its business, and the rooms of step 2 ([0018](0018-online-games.md)) pass by it.
- **The page to get the app, `get.html`, is not on the list,** and neither are its own script and styles. It is no part of the app ([0016](0016-android-releases.md)).

## A new version

- **It waits for a quiet moment:** the start page is open without a dialog, nothing is being opened, every game and setting is saved, the app is hidden, and it is the only tab. Closing the app does the same. So nobody sees it, and never in
  a game, a setup or the settings. A game under "Go on" goes on in the new version.
- **Someone can come back in between.** So the page asks again after every wait, and loads again only if it is still quiet. Otherwise it stays as it is, and does it at the next quiet moment. Until then a sound that
  was never used can be missing.
- **Two tabs wait for each other,** because the other one can be in a game. Both can still have another version, for example after a forced reload. Then the rules of [0007](0007-session.md) keep the games right.
- **The web app does not go back by itself.** If it does not start, text in `index.html` says after 5 seconds that the games are still there, and to close and open the app. The browser looks for a repaired version without
  our code. Going back means publishing an older state again.
- **An older version keeps what a newer one saved,** and says so. See [0007](0007-session.md).
- **The Android app has none of this.** It has its own updates ([0015](0015-android-updates.md)), so nothing is registered when Capacitor says that it is the app. It leaves `sw.js` and `_headers` out ([0014](0014-android-app.md)).

## Keeping the games

- **The browser is asked to keep them only for an app on the home screen.** In a tab Firefox would ask a question out of nowhere.
- **On an iPhone the start says to put the app on the home screen before the first game.** Safari
  [deletes what a tab stored](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/) after 7 days without a visit, and the app on the home screen has a storage of its own.

## What the pages send

`public/_headers` has one rule for every file.

- **Only our own files run, and nothing is asked of other websites.** The Content-Security-Policy has no `unsafe-inline`: Preact sets styles from code, which is allowed. Pictures may be `data:`, for the drawn dice.
  So Vite may not put a small font inside the CSS: `assetsInlineLimit` is 0.
- **Nothing says "keep this for a year".** Cloudflare sends such a header with a 404 too. Someone who came just after publishing could have a white page for a year. The service worker has the files anyway.
- **Nothing is drawn before the theme is known,** so there is never a flash of another one. The app draws itself at once with the saved theme, and the text for when it does not start stays hidden until then. No script inside the
  page is needed for that.
- **Search engines are asked to stay away,** because of the name ([0003](0003-name-and-sharing.md)).
- **The browser tests run on Cloudflare's own server, on the computer itself,** so they get these headers.

## Publishing

This is about the web app. The Android app goes online in another way: see [0016](0016-android-releases.md).

- **GitHub publishes, from `main`, after all checks, and exactly the files that the browser tests used.** On a computer every program and agent could reach the key. In GitHub only the jobs that publish or go back get it, in three steps, and a
  pull request never does. That only `main` may use it is a setting on GitHub: see [releasing](../releasing.md). What still could reach it: a harmful version of `wrangler` itself. So its updates are read
  before they are merged.
- **The files are put aside right after the build,** before a browser or a test runs, and no package may run a script when it is installed there. So a harmful test package cannot change them. What takes
  part in the build still can: Vite, Vitest (its settings are in the same file) and Preact.
- **The code of the rooms is not among those files.** `wrangler` puts it together in the step that has the key, from the same commit and the same lock file as in the tests. That does not run our code. `wrangler.jsonc` may not have a `build`, because
  such a command would run there.
- **Going back can also be asked for,** with `back`. That runs without the checks, because it is for when something is wrong, and it can only bring back what was online before.
- **The key is for this one Worker.** Cloudflare says that such a role
  [applies only to the Workers that were chosen](https://developers.cloudflare.com/workers/authorization/workers/), and that an Editor cannot create or delete any. We did not try it. But a Worker can
  [use any storage in the same account](https://developers.cloudflare.com/workers/authorization/workers/#bindings) without a right to that storage. So who has the key could publish something here that reads it.
- **The log is public,** and `wrangler` can print the name of the account. So `scripts/publish.ts` shows only the lines that we know, and error codes.
- **Afterwards every file and header online is compared** with what was tested, for about two minutes at most. A file that does not come within ten seconds counts as missing. If they differ, it goes back to the version before and the run fails. It also looks at a path without a file, and asks the rooms for their protocol. The first version with rooms cannot go back: see [0018](0018-online-games.md#the-first-version-with-rooms).
- **The address is yahtzee.burnpile.workers.dev,** the `homepage` in `package.json`, for the web app and later the rooms. Games belong to an address. Another one would leave them behind, until the backup of step 3 can move them.
- **`wrangler` is only for developers.** It pins a `ws` with known holes, so `overrides` in `package.json` takes a newer one. Remove that when `npm audit` is clean without it.
