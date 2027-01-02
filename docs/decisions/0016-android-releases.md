# 0016: How the Android app goes online

The owner makes a release with one command on their own computer, and types the version as a yes. How to do it is in [releasing](../releasing.md).

## Can hardly change later

- **A number that may have been online is never used again,** also when the upload failed halfway. Some phones may have it, and they take only a higher one.
- **Every version is one step higher:** `2.1.3` is followed by `2.1.4`, `2.2.0` or `3.0.0`. So a typing mistake cannot jump to 999, after which nothing would be higher.
- **The link on `/get` is `app.apk` at the address for updates.** It is always the newest, so the page does not change with a release.

## Why not on GitHub

This repo is public, and whoever signs can change the app on every phone. A stolen login, a harmful action or package there would be enough. On the owner's computer there are packages too, so they never meet a key:

- **The command uses only Node and our own files,** and there is no npm script for it. `npm run` lets a package bring its own `docker` or `git`. Tests hold both.
- **Each step is a container that sees only what it needs.** `scripts/android/containers.ts` is the whole list, with a test for who sees a key and who has a network. What signs has none.
- **Two copies of the commit.** The build may write in one. What signs, checks and uploads comes from the other. Out of the build comes one file, the APK, and the web files for phones are taken out of that APK.
- **The store of Gradle begins empty,** so nothing stays of a branch that was built on this computer before.
- **What still can go wrong:** a package that takes part in the build can change the app itself, before we sign it. So we have few, pinned by hash, and read what changes. And every program of the same user can read the folder with the keys.

## What a release proves before it is online

- **The real old app takes the real new version.** Nobody can look into such an app, so the rehearsal plays through the screen, as a screen reader does. Inside the emulator our own site answers under the real address. For that, this one phone trusts a
  root certificate that was made a minute before and is thrown away with it.
- **From the version before, and from the oldest APK in `released`.** After some versions with only web files most phones still have an older APK.
- **The first version too:** a fresh app must accept our list. Otherwise it could never get a second one.
- **The list is verified with the key inside the APK,** because that one decides on a phone.

After it, the old app does the same at the real address.

## How it goes online

- **A site of its own at Cloudflare,** because every upload replaces a whole site. Its key can change only that one, with the same hole as in [0013](0013-offline-and-online.md): it could read the storage of other apps in the account.
- **Two uploads.** First the new files, next to the old list. Then the new list. So a list never names a file that is not there yet. The files of the version before stay, for a phone that has just read the old list.
- **The list also says `commit` and `before`.** The app skips those. We know which code is online without a tag, and `--check` can find the old APK.
- **No way back online.** Phones that have the new version would not take an older one, so a repair is the next number.

## The page to get the app

- **`get.html` is no part of the app.** It is plain HTML with a few lines of script that put your device first. The Android app and the service worker leave it out.
- **It offers the Android app only when `updateAddress` is real.** An address that ends in `.test` can never exist, so that is our sign for "still to fill in".
- **The QR code is drawn while building,** by `uqr`. That package is not in what we ship.

## Left out

A command for a reset after the update key was stolen, and signing the list with the app key. The app can do both ([0015](0015-android-updates.md)). First the key of Cloudflare is taken away, and then a stolen update key can send nothing. That leaves the time to build and practise it.
