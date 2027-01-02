# Putting a version online

## The web app

The owner said yes to the first time on 2027-01-02. Later versions of the web app go online without asking again, when all checks pass: see the issue "Put the web app online for the first time". The exception is step 8 of "Once, before the first release" below: after the Android values are filled in, do not publish it until the first Android version is online. Every release of the Android app still needs the owner's yes.

**Before the key goes in,** set this up on GitHub. No file here can do it, and nothing warns when it is missing:

- The environment `web` exists, and only the branch `main` may use it. Look at this also when it is there already: GitHub makes one without any rule when the workflow runs before it exists.
- `main` takes changes only through a pull request with six passed checks, also from administrators: "Lint, types, unit tests and build", "Browser tests", "Android app", "Android updates", "Android release" and "Secrets and dependencies". A new check does not count until it is added there.
- "Android release" makes four releases with throwaway keys, and that takes half an hour. In a pull request that changes nothing that matters to a release it makes none, says so and passes. The list is in `scripts/android/matters.ts`. On `main` it always makes them, so look there after a change of the screens: the practice reads the words on them.
- `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are secrets of that environment, never of the repository. Every workflow on every branch here could read those.

**Each time:**

1. Raise `version` in `package.json` in a pull request, if people should see another number in "About". A new version reaches them without that too.
2. Run `npm run publish:web`. It needs the [GitHub CLI](https://cli.github.com) and the right to write here.
3. Follow it with `gh run watch`, or under "Actions" on GitHub. It runs all checks of the web app again, publishes, and compares what is online with what was tested. It also asks the server for its protocol, and for a file that is not there.

Everyone gets the new version by itself, at a quiet moment. See [0013](decisions/0013-offline-and-online.md).

**To compare it again yourself:** check out the commit that is online, and run `npm ci`, `npm run build` and `node scripts/online.ts`. This only reads.

**To go back one version yourself:** `npm run publish:web -- -f back=true`. It goes back at once, without the checks, and compares nothing. So compare it yourself afterwards, with the commit that should be online now.
**Use `back` only once, and never after a run that already went back by itself.** It takes the version that was online before this one. A second time that is the wrong version again. Then publish a fix. So never press "Re-run" on GitHub for a run with `back` either: that goes back a second time.

### When the web app is wrong

| What | Do |
|---|---|
| The run is red before "Put it online" | Nothing changed online. Fix it on `main` and run it again |
| The run is red at "Put it online" | It may be online or not. It does not go back by itself then. Compare it yourself with the commit of this run and with the one before, as above. If it is half of each or you do not want it, do the line "A mistake is online" |
| The run is red at "Compare what is online with it" | It went back to the version before by itself. Look at the step after it. If that failed too, do the next line |
| Only `/rooms/hello` is wrong, and the files are right | Maybe the free requests of this day are used up, also by something else in the account. Then a good version went back. Wait until after midnight UTC, and publish again |
| A mistake is online | Undo the change in a pull request, and publish `main` again. That takes some minutes. Saved games stay, also those of the newer version. If it cannot wait, first go back one version, as above |
| The server with the rooms is wrong, and going back does not help | Set `ROOMS` to `"off"` in `wrangler.jsonc`, in a pull request, and publish. Then only the files are there, and rooms stay saved. This helps only when `/rooms/` is wrong: files and the answer for a file that is not there are served in the same way with it off, and need a fix of their own. Never take the class `Room` or its line in `exports` away: that deletes every room, and Cloudflare cannot go back past it |
| The step says "Cloudflare gives code 10000" or "9109" | The key is wrong, was removed or has expired. The owner makes a new one |
| The service worker itself is wrong, and keeps phones on a bad version | Publish a `sw.js` that removes itself: in `install` call `skipWaiting()`, and in `activate` delete the stores that start with `app-`, then call `registration.unregister()`. Browsers always fetch `sw.js` again, whatever is stored. Never delete anything else. `tests/e2e/offline.spec.ts` fails with such a worker, and then nothing can be published: take that file out in the same pull request, and bring it back with the repaired worker |
| The key may have leaked | The owner deletes it in Cloudflare at once. Then compare what is online, as above |

### Once: the first version with rooms

Cloudflare never goes back to a version from before the class `Room`. So this one goes online alone (#64):

1. Publish `main` as it is, and compare it. Merge nothing else from here.
2. Merge only the empty room server. When the checks of `main` passed, publish it.
3. If the step "Put it online" fails with code 10000, the key may not do this. Nothing changed online. Ask the owner for a key with "Admin" instead of "Editor", still for only this Worker.
4. **If the comparison is wrong, the step "Go back to the version before" fails too.** That is expected for this one version, and the new version is still online then. A new class can be slow to appear. So wait some minutes, run `node scripts/online.ts` from that commit again, and read what differs:
   - Nothing: it is right after all. Go on with step 5.
   - Only `/rooms/hello`: look at the free requests in the table. If it is not that, set `ROOMS` to `"off"` and publish.
   - A file, or `/nothing`, the answer for a file that is not there: `"off"` does not help. Publish a fix for it.
5. When it is right, do this in this order:
   1. Write down the "Current Version ID" from the log of the step "Put it online".
   2. Compare it yourself, as above.
   3. Open the start page and `/get` in a private window.
   4. Open `/rooms/hello`, which gives `{"protocol":1}`, and `/nothing`, which gives a 404.
   5. Take a device that had the app before, and open the app there without a connection.
   6. Run `node scripts/android/release.ts --check`.
   7. Publish the same commit once more. Then go back one version with `back`, once. The "Current Version ID" in its log has to be the one you wrote down. The files are the same in both, so only this shows that it went back.
   8. Compare again.
6. Only then merge something else, and take this part out.

## The Android app

Only the owner does this, on their own computer. It needs Docker, `/dev/kvm`, Node 24, the [GitHub CLI](https://cli.github.com) and about 15 GB. Nothing for it is on GitHub, so nobody can start it there.

**The folder with the keys** is outside the repo, and has a copy somewhere else:

| File | What it is |
|---|---|
| `app.p12` | The app key. Without it the Android side can never change again |
| `password.txt` | Its password. Leave it out to type it each time |
| `page-updates.pem` | The update key. It has no password |
| `cloudflare.env` | Two lines: `CLOUDFLARE_API_TOKEN=` and `CLOUDFLARE_ACCOUNT_ID=`. The key may change only the place with the Android files: "Specified Workers", "Editor" |
| `released/` | Every APK that was online. The command fills it. Copy it with the rest |

**Every program of the same user can read this folder, also an agent.** Typing the password protects the app key, but not the update key: who has that and the Cloudflare key can send false web files to phones. So it is better to keep the whole folder on something that you take out.

The values that everyone may know are in `android/gradle.properties`: the id, the address for updates, and the public halves of both keys. The address of the page is `homepage` in `package.json`. They are filled in, and the id and the app key can never change. While one of them is not real, the command stops.

### Once, before the first release

The app key and the update key exist already. **Never make new ones:** everything here only reads them. Run the `openssl` commands in the folder with the keys, and the others in the repo.

1. **Publish the web app** before step 5, and see that `/get` opens. It has no button for Android yet.
2. **Make the place for the Android files at Cloudflare:** a new Worker with another name than the web app, and with its `workers.dev` address on. Give it this code, because a new one says "Hello World" to everything, and then `--first` thinks that there is a version:
   `export default { fetch: () => new Response(null, { status: 404 }) };`
3. **Make the key for only that Worker,** for `cloudflare.env`. It cannot make a Worker, so that one has to be there first.
4. **See how long the app key is valid.** It can never change, so it has to be decades: `openssl pkcs12 -in app.p12 -nokeys -clcerts | openssl x509 -noout -enddate`
5. **Fill in `android/gradle.properties`,** all in one pull request. Nothing of it is secret:
   - `appId=` the id for ever. It may not end in `.test`, which means "not filled in yet".
   - `updateAddress=` the address of the Worker from step 2, such as `https://name.account.workers.dev/`. With the `/` at the end, and not the address of the web app.
   - `updateKey=` what this says: `openssl pkey -in page-updates.pem -pubout -outform DER | base64 -w0`. Put it in `.gitleaks.toml` too, or the check for secrets takes it for one.
   - `appKey=` what this says: `openssl pkcs12 -in app.p12 -nokeys -clcerts | openssl x509 -noout -fingerprint -sha256 | cut -d= -f2`
6. **In the same pull request,** run `node scripts/android/side.ts --same`, and put the id and the app key in `scripts/android/one-place.test.ts`, which guards them.
7. **Log in to GitHub on this computer:** `gh auth login`. The command asks there if `main` passed its checks.
8. **Do not publish the web app again until the first version is online.** Its button on `/get` would lead to nothing.

Then make the release, as below. The first one needs no higher `version`.

**We have no developer account at Google, and nothing here needs one.** Once Google checks developers in someone's country, installing the APK, or a newer one, takes Android's own extra steps. Updates of the web files go on as always. The free account only takes an id that no phone has seen, so after the first release only the full account ($25) is left, should we ever want one.

How such keys are made, for whoever starts again with another app. `app.p12` is one RSA or EC key with a certificate for decades: `keytool -genkeypair -storetype PKCS12 -keystore app.p12 -alias app -keyalg RSA -keysize 4096 -validity 36500 -dname CN=dice`. `page-updates.pem` is a P-256 key: `openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out page-updates.pem`.

### Every release

1. Raise `version` in `package.json` by one step, in a pull request, and merge it. Wait until all checks of `main` passed.
2. Update this folder to `main`, and run `node scripts/android/release.ts <folder with the keys>`. Only for the very first version, add `--first`. Not through `npm run`: a package could put its own `docker` or `git` in front of the real one, next to your keys.
3. It builds, signs, checks and rehearses. That takes a while. Nothing is online yet.
4. Read what it is going to do, and type the version. Anything else stops it.
5. It uploads, compares, and lets an old app find the new version at the real address.
6. Copy the folder with the keys again. Only now, after the first version, run `npm run publish:web`: `app.apk` is there, so `/get` can show the button.

`node scripts/android/release.ts --check` does the last look again. It needs no key, and changes nothing.

### When a release stops

| Where | What is online | Do |
|---|---|---|
| Before you typed the version | Nothing changed | Repair it and run it again |
| At "Upload the files" | Files that nothing names yet | Run it again. It replaces them |
| At "Upload the list" | The old or the new version, never half of it | `--check` says which. If it is the old one: this number is used up, so raise `version` once more |
| After that | The new version | Run `--check`. Phones on which it does not start go back by themselves. Repair it with the next number. Never put the old list back |
| "The statistics changed" or "The game changed", and it was meant so | Nothing changed | Look at both texts. If a page only shows other numbers now, teach `scripts/android/rehearse.ts` that in a pull request |
| "This did not come", after a button or a page got another name | Nothing changed | The rehearsal finds its way by the words on the screen. Put the new word in `scripts/android/rehearse.ts`, **next to the old one:** an older APK that it also plays still has that |

### When something is lost or stolen

| What | Do |
|---|---|
| The Cloudflare key | Delete it at Cloudflare at once, and make a new one. Then `--check`. Phones with the app took nothing false. Someone who installed it for the first time in between may have: tell your friends, and compare with `appKey` |
| The update key is lost | Use your copy. Without one, everything keeps working, but no new version can come. Open an issue: the list must then be signed with the app key, and the command cannot do that yet |
| The update key is stolen | First delete the Cloudflare key, so nobody can send anything. Then open an issue for a release with `reset=yes`, which the command cannot make yet. It needs a new update key in `android/gradle.properties` and a higher Android side. **Two rules:** its version is the number right after our last real one, and from then on every list is signed with the app key. See [0015](decisions/0015-android-updates.md) |
| The app key is lost | Use your copy. Without one, web files can still be updated, but the Android side never again |
| The app key is stolen | Delete the Cloudflare key first. Android has no way to take a key back. Open an issue before the next release |
| The address for updates is lost | Make a new place and its key, as in steps 2 and 3 of "Once, before the first release". In one pull request put the address in `android/gradle.properties`, run `node scripts/android/side.ts` and raise `version` by one step. Release it with `--first`, because nothing is online there. Then `npm run publish:web`, or `/get` keeps the old link. Everyone has to put that APK on top by hand, from `/get`. Their games stay |
| The address of the web app is lost | Change `homepage`. The Android app does not notice. Games in the browser belong to the old address |

## Keep the tools for the Android app up to date

They are pinned with hashes, so they stay old until somebody moves them. **The moment to look is the start of January, April, July and October.** Then there is an issue named like "Android tools 2027 Q1", and Dependabot says what it found.
It does not see the Android SDK and `gitleaks`, and it can miss a new AndroidX: Google's list has no dates, and Dependabot then skips a version. So look at these three yourself each time. If nothing is new, close the issue.

**Never merge Dependabot's pull request for these, check out its branch or copy a file from it,** also when its checks pass. Nobody compared its hashes. Make one of our own with everything in it. Leave the other open: it should close itself after that.

| What | Pinned in | What may move | Where the hash comes from |
|---|---|---|---|
| Node and Java | `FROM` in `scripts/android/Dockerfile` | The hash of the same tag. Another Node goes with `.nvmrc`, another Java with Capacitor | The `Digest` at the top of `docker buildx imagetools inspect node:24-slim`, and the same for `eclipse-temurin:21-jdk-noble`. There is no second source |
| Gradle | `android/gradle/wrapper/`, and its version and the hash of its jar in `scripts/android/one-place.test.ts` | Any stable version | Both from [Gradle's list](https://gradle.org/release-checksums/), "binary-only ZIP" and "wrapper JAR". Never from what you downloaded |
| AndroidX and JUnit | `android/app/build.gradle` | The same | Step 3 makes it from the first download. There is no second source |
| Gradle's plugin for Android | `android/build.gradle` | Only to the version in `node_modules/@capacitor/android/capacitor/build.gradle`, with a new Capacitor | The same |
| The Android SDK | `ADD` in `scripts/android/Dockerfile`, with the names of the files below it. The revision of the platform is also in `platform.xml` | Platform and phone: another revision of 37.0. Another Android is an issue of its own. Build tools: only to what the plugin asks for. The others: any | Step 2 |
| `gitleaks`, which looks for secrets | `.github/workflows/ci.yml`, the job `safety` | Any stable version | The `Digest` at the top of `docker buildx imagetools inspect ghcr.io/gitleaks/gitleaks:<tag>`, with a tag from [its releases](https://github.com/gitleaks/gitleaks/releases). There is no second source. Change the tag and the hash together. It is no part of the app, so steps 1 to 5 are not needed. "Secrets and dependencies" on GitHub tries it |
| The images of Android 8.1, 9, 10 and 14 | `scripts/android/phone.sh` | Leave them, unless there is a reason: they stand for old phones | As for the SDK. They are in the second list |

1. **Run `npm ci` and `npm run android` before you change anything.** Step 3 needs what that makes.
2. **Change the versions and hashes.**
   - Gradle: run this twice, because the first time the old version does it. Then delete `android/gradlew.bat`.
     `scripts/android/gradle.sh wrapper --gradle-version <version> --gradle-distribution-sha256-sum <hash of the zip>`
   - AndroidX: this shows the newest stable version of each.
     `for name in activity appcompat; do curl -sSf "https://dl.google.com/android/maven2/androidx/$name/$name/maven-metadata.xml" | grep -oE '<version>[0-9.]+<' | tail -1; done`
   - Android SDK: this shows the size, SHA-1 and name of the newest stable files in Google's lists.

     ```sh
     for list in repository2-3 sys-img/android/sys-img2-3; do
       curl -sSf "https://dl.google.com/android/repository/$list.xml" | tr -d '\n ' | sed 's/<remotePackage/\n&/g' | grep channel-0 |
         grep -oE '<size>[0-9]+</size><checksumtype="sha1">[0-9a-f]+</checksum><url>(platform-37\.0_|build-tools_r36_linux|platform-tools_[^<]*linux|emulator-linux|x86_64-37\.0_)[^<]*' |
         sed 's/<[^>]*>/ /g'
     done
     ```

     Download a new one from the address in the Dockerfile, and compare `stat -c %s` and `sha1sum` with the list. Stop if one differs. Only then pin its `sha256sum`. The list is on the same server as the file, so this only proves that it arrived whole.
   - The licence of the SDK: this has to say `ddbc2ce695a1f9b16b4f4665f1e3a60149cf3c04`. Anything else is a new text. Only the owner can accept that, so ask first.
     `curl -sSf https://dl.google.com/android/repository/repository2-3.xml | sed -n '/<license id="android-sdk-license"/,/<\/license>/p' | sha1sum`
3. **Make the new hashes and the lock file,** if Gradle, a library or the plugin moved. Without an empty store some are left out.

   ```sh
   docker volume rm --force yahtzee-android-gradle
   scripts/android/gradle.sh --write-locks --write-verification-metadata sha256 testTrialUnitTest assembleTrial assembleRelease assembleDebug
   ```

   Read the difference in `android/gradle/verification-metadata.xml` and `android/app/gradle.lockfile`. **Stop if a version that was there before got another or a second hash.** Only what you expect may be new, with a licence that rule 7 in `AGENTS.md` allows, and `CREDITS.md` stays true.
4. **If something in `android/` changed,** run `node scripts/android/side.ts`. Add `--same` if `gradle.lockfile` is as it was: then no phone needs a new APK for it.
5. **Try it:** `npm run check` and `npm run android`. Then `scripts/android/phone.sh` with `npm run test:android`, `phone.sh 34` with the same, and `phone.sh 27` with `npm run test:android -- older.spec`. GitHub runs only Android 17.
6. **On GitHub "Android app", "Android updates" and "Android release" must pass,** like the other three.
