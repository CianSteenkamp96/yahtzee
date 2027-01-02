# 0015: How the Android app updates itself

The app finds new versions itself, takes only ours, and goes back by itself when one does not start. It is our own code in `android/app/src/main/java/app/dice/updates/`. What decides is plain Java without Android,
tested in `android/app/src/test/`. `tests/android/updates.spec.ts` does the whole way in an emulator.

## Can hardly change later

- **Two keys may sign a new version: the update key and the app key.** The public half of the first is in `android/gradle.properties`. The second is the one that Android knows the app by. It is for when the first is lost: phones notice
  nothing, and both follow the same rules. If the app key is lost, the Android side can never change again, but web files still can.
- **The list with the newest version is called `latest`,** at most 4 KB. First a line with the signature in Base64, then the lines that were signed: `app`, `version`, `side`, `android`, and `web` and `apk` with a name, a size and a SHA-256. There can also be `reset=yes`, see below. Lines that
  an app does not know are skipped, so a later version can add some. The signature is checked before anything is read, and the kind of key decides how, never the file. `scripts/android/sign.sh` writes it.
- **The newest APK is also at `app.apk`** on our site, next to the one with its version. `/get` leads there, so that page does not change with a release. Phones that have the app do not use it: they go by `latest`.
- **The address of our site** is in `android/gradle.properties`. Installed apps keep asking it. If it is lost, an APK put on top by hand brings a new one, and the games stay.
- **The words between the page and `UpdatesPlugin.java`,** in `src/platform/android-updates.ts`. After going back, an older page runs on a newer Android side. So words are added, and never changed.

## Two kinds of updates, one version

- **Most versions are only web files,** about half a megabyte. They are used after the next start of the app, or with "Restart now" on the start page. Never in a game.
- **A version that needs another Android side is an APK.** The app downloads it, and Android asks if you want it. The first time, Android also has to allow that this app installs something.
- **`android/side.json` has the number of the Android side.** `latest` says which number the web files need. A phone with a lower one takes the APK, which has the same web files in it. `npm run check` fails when something in
  `android/` or the version of Capacitor changed, until someone ran `node scripts/android/side.ts`. With `--same` the number stays, for a change that the page does not notice.
- **Never an older one.** What is not higher than the version of the APK and of every folder is left on the site. That needs no memory, and it is the same for both keys: an old list that someone sends again brings nothing back.
- **After a stolen update key there is `reset=yes`.** A false version 999 would block every real one. So a list with that line takes away every version from its own number up that came with the update key. Only the app key can sign it, and only for an APK with a higher Android side, which has
  another update key in it. Once that APK is installed, the same list does nothing any more.
- **Two rules for whoever makes that reset.** Its version is the number right after our last real one: a false version in between would stay. And from then on, sign every `latest` with the app key: a phone that did not
  install the reset yet does not know the new update key, and would never get a version again.

## Which version runs

- **Each version is a folder, with a mark when it has worked on this phone.** The highest with a mark is the one that works. A higher one is on trial. Older folders go only when a higher one has the mark. This is in the part of the app that Android never copies.
- **A version is ready when its page is drawn and the storage answered** at least as well as it did for the last version that worked. Reading the last game is best, then "there is no game", then everything else. So a version that cannot read a game goes
  back, and on a phone where the storage is broken anyway a repair still comes in.
- **Only the first answer after a start can say that the storage is broken.** One that fails later, such as on a full phone, says nothing about the next version.
- **It has 30 seconds on the screen.** `games.open()` always answers within 10. After that, or when its page crashes, the version before it comes back at once, and the app says so. If the whole app stops while it is on the screen, that counts as well. Someone who
  leaves did not see a failure, but those seconds count on.
- **After two failures it waits** until someone taps "Look for a new version". A repair has a higher number, so it is always tried.
- **The files in an APK go the same way,** also when someone installed it by hand. They always run from the APK itself. When they work they are copied to a folder, so the next APK has something to go back to. On the very first install there is nothing to go back to, and they always run.
- **Java looks for new versions, not the page.** So a version with a broken screen still gets its repair. It looks at the start and when you come back to the app, at most every 6 hours.
- **A version is written to the disk for real before it gets its number and its mark,** so a phone that loses its power does not keep an empty one.
- **Whatever is wrong with the folders, the app opens** with the files in its APK, and still looks for a repair.
- **The memory with failures may be lost.** Then the version that works still runs, and one that failed gets two more tries.
- **A new version may save nothing in a new shape before it is ready.** If it does anyway and then fails, the older version leaves that game alone ([0007](0007-session.md)), and the repair opens it again.

## What it cannot do

- **Android never installs an older APK.** Broken Java cannot go back by itself. So a release tries the real APK first (#12), and the repair is a higher APK, put on top.
- **It goes back only until a version is ready.** One that breaks later needs a repair.
- **A thief with the update key and our site can send false web files** to phones, until a reset arrives.
- **A thief with only our site** can give no phone that has the app something false. They can hold updates back, and send an older list of ours again: a phone that has less than that takes it. But **who installs for the first time has nothing to check with.** They can get a false app from a false page. So that
  site needs a good lock, and the fingerprint of the app key is in `android/gradle.properties`, to compare with.
- **An old list that is still right is not noticed.** A phone that missed some versions could get one of those. It is still newer than what it has.

## Why not a plugin that exists

`@capgo/capacitor-updater` is 33,500 lines of Java and sends statistics unless told not to. `@capawesome/capacitor-live-update` signs the file but not its version, so an old one can be sent again, and it goes back to the files in the APK instead of the last ones that
worked. Neither installs an APK from our own page, and that is the part with the most risk.
