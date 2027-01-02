# 0014: The Android app

The same web files in [Capacitor](https://capacitorjs.com) 9, with a little Java of our own. It needs no connection to play. It may use one only to look for a new version of itself, see [0015](0015-android-updates.md).

## Can hardly change later

- **The address of the page is `https://localhost`.** All games and settings are kept under it, so another one would begin without them. `scripts/android/apk.ts` checks it in the finished app.
- **The id** is one line in `android/gradle.properties`. Android sees another id as another app, without the games. It says nothing about the name, which can change ([0003](0003-name-and-sharing.md)). It ends in `.test` until the first
  real release, so nobody gets an app that can never be updated.
- **A version in `package.json` gives the version code:** `2.1.3` is `2001003`.
- **Android makes no backup of it,** and copies nothing to a new phone (`allowBackup` off, and `no_copies.xml` for Android 12 and later). Half a copied database could come back. Step 3 makes the real backup.

## How it behaves

- **Back** walks through the history of the page ([0010](0010-menus.md)). On the start, the app goes to the background and stays as it is.
- **The screen stays on in a game,** until nobody touches it and nothing happens for 5 minutes. Then the phone's own time begins. `src/platform/screen.ts` decides. A browser does the same, if it can.
- **A page that crashes comes back,** and the game with it, because every action is saved first. A second crash within 30 seconds closes the app, or it would go round for ever.
- **The page is behind Android's bars,** and `env(safe-area-inset-*)` keeps text and buttons out of them. The icons in the bars are as dark or light as the text of the theme. A WebView before 140 cannot do that,
  so there the bars get the colour of the floor.
- **Android 8.1 is the oldest,** because that is the oldest one on which we tried to install an update. GitHub only runs Android 17. After a change in how we update, also run `scripts/android/phone.sh 27` with `tests/android/older.spec.ts`, and
  `phone.sh 34` with the other tests.
- **A WebView before 111 shows a page that says what to do,** because Vite builds for that version. It is in `android/app/src/main/assets/`. Capacitor shows the same page if ours cannot be read, so it fits both.
- **Text grows with the letters of Android,** up to the 200 % that it has. See [0009](0009-game-screen.md#large-text). `LARGEST_TEXT` in `MainActivity` is the most that we tried.
- **Always upright.** On its side, a phone has too little height for the game.
- **The page may load only what is in the app.** On the web the server says so in a header. Here `scripts/android/web.ts` puts the same rule in the page, from `public/_headers`. That file and `sw.js` stay out of the app. Capacitor's own ways to fetch something do not obey that rule, so they are off.
- **`navigator.onLine` is always true in the app,** because Capacitor does not ask to look at the network. Online games must not ask it.

## How it is built

- **No `@capacitor/cli`.** It only copies files and writes Gradle files. `scripts/android/web.ts` and `android/app/build.gradle` copy `dist/` themselves, so nothing that is made lands between our own files.
- **Everything to build it is in a container,** `scripts/android/Dockerfile`, pinned by version and hash. Gradle checks each download with `android/gradle/verification-metadata.xml`. What ends up in the app is in
  `android/app/gradle.lockfile`, and a test compares that with `CREDITS.md`.
- **Two kinds.** `release` is not signed here. `trial` is the same app with keys made on the spot by `scripts/android/trials.ts`, a site on the computer that runs the tests, and a page that a test can look into. Its id ends in `.trial`, so it can never sit where the real app belongs.
- **The tests in an emulator are only for what a browser cannot show.** They use the real sensor, motor, back button and restart. A screen without a window draws slowly, so they say nothing about speed.
- **What the hashes do not prove.** Gradle's are those of our first download: a later change is noticed, a library that was already wrong is not. `unzip` and the libraries for the emulator come from Ubuntu in the version
  of that day, checked by its signature. `npm` runs outside the container, except in a release, with the hashes in `package-lock.json`. Dependabot looks at none of it but npm, so a new Gradle or Android tool is ours to notice.
- **The check of a pull request has no secret, no key and no cache that a release uses.** A stranger can change what it runs. A release is made in another way, see [0016](0016-android-releases.md).

To use a newer library or Capacitor, change the version, and then run this. Without an empty cache some hashes are left out. Read what changed in both files.

```sh
docker volume rm yahtzee-android-gradle
scripts/android/gradle.sh --write-locks --write-verification-metadata sha256 assembleTrial assembleRelease
```
