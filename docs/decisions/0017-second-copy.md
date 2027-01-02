# 0017: A second copy of finished games on Android

Android's web view never promises to keep its storage. When the phone is almost full, it may delete everything in it. So the Android app keeps every finished game a second time, in files of its own.
`src/session/second-copy.ts` decides what goes where, and `GameFiles.java` only reads and writes text. In a browser there is no second copy, and nothing is different there.

## What is saved

- **One file for each finished game,** `no_backup/games/<id>.json`. The text is the `SavedGame` of [0007](0007-session.md), exactly as IndexedDB has it. There is no list and no summary that could be wrong.
- **Not one file with all games.** That would have to be written again after each game, with room for it twice, on a phone that is almost full. It would also have to be read as a whole at each start, to see what is missing. Now only the names are
  compared, and what gets damaged is one game. It costs room: 5,000 games of 3 KB took 40 MB in the emulator.
- **Android never deletes or copies that folder by itself** ([0014](0014-android-app.md)). "Clear storage" in Android's settings and removing the app take both the games and their copy.
- **A file is there as a whole or not at all.** It is written as `<id>.new`, and gets its name when it is really on the disk.
- **Java never replaces or removes a game.** It has no word for that.
- **Not in it:** the game that is on, and the settings. They are gone when the web view loses its storage.

## How they come together

After the page is there, and after each game that ends, the app compares the two lists of ids. What only the files have goes to IndexedDB, and what only IndexedDB has goes to a file. So games from before this version, a write that
failed and a phone that went back to an older version need nothing of their own.

- **Each `id` is there once,** and neither side replaces what the other has: a finished game never changes. A file that has another `id` inside than in its name is left alone, or it would count twice.
- **Every finished game gets a file, also one that this version finds broken.** It may be this version that is wrong. Only an `id` that is no good name, or something that does not fit in text, leaves one out.
- **Only what can be read comes back.** The rest stays in its file, and is tried again at each start. A game of a newer version comes back as it was. The statistics count it as one that this version cannot read.
- **One bad game never stops the others.** Files are written 20 at a time, because each waits for the disk. After two parts in a row without an answer it waits until the next time. When one direction fails the other still goes on. What was not complete is tried again after the next game, at the next start, and when someone opens the statistics.
- **A version is ready without it** ([0015](0015-android-updates.md)). The app first says what the storage answered, and only then looks at the copy. Capacitor has one thread for all plugins, so the files have their own: a slow disk would
  otherwise hold up that answer.
- **The statistics wait for games that are coming back,** for 30 seconds at most. Nothing else waits.
- **Only names are compared.** A file that gets damaged while IndexedDB still has the game is not noticed. It is lost only if the web view loses its storage too. Reading every file at each start would cost more than that is worth.

## How long it takes

Measured with 5,000 games of 3 KB in the emulator, and for the page alone in Chromium with the processor 6 times slower. Not on a real phone. Other programs kept the
computer busy for all but the third line. On a quiet one the page alone needed less than half of these times.

| | Emulator | The page alone, 6 times slower |
|---|---|---|
| A start with nothing to do | 0.1 to 0.2 s for the list of files, behind the start page | 0.03 s |
| After a game that ended | 0.02 to 0.04 s for the file | 0.2 s, and the page stands still for at most 0.06 s |
| The first time, all games to files | 18 to 23 s in four tries. The page stood still for 0.9 s once, for 0.2 s once, and else for less than 0.05 s | 3 s, never more than 0.05 s at once |
| Everything lost, from the start to the statistics | 7 s, of which 2 to 3.5 s is counting, as always | 7 s, at most 0.3 s at once |

## Can hardly change later

- The folder, the names of the files, and the three words between the page and `GameFilesPlugin.java`: `names`, `read` and `add`.
- **An `id` has only letters, numbers and `-`, and 64 of them at most.** Another one never gets a copy. So ids from the server in step 2 must fit. The usual base64url does not, because it has a `_`.

## For later

- **Deleting on purpose does not exist yet.** The app has no button that removes a finished game or the statistics. Whoever makes one has to save a mark that the game was deleted, in both places and in the backup. Otherwise it comes back from the other.
- **Step 2:** "the same `id` is the same game" holds for games on one device. Of one online game every player saves their own, with another "you". If two people ever use the same backup, or one person joins twice, the `id` alone is not enough.
  Decide that before the first online game is saved.
- **A file with a broken game is never replaced,** because only names are compared and no file is written over. So whoever repairs a stored game, or brings a good one from the backup, has to take care of its file too.
- **Step 3, the backup to Google Drive,** can use the same text for each game, the same test of what may come in, and the same way to bring two sides together. Only the files cannot be the same: thousands of small ones are too slow there.
