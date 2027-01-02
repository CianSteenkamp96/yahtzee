# 0007: A game on this device, and how it is saved

A screen plays through one `Session` from `src/session/`. It asks for actions, and gets a new view and the step that was done. Online games get
the same one. What is allowed, rolled or won still comes only from `src/game/`.

## Saved first, then shown

- **Nothing is played that is not saved.** A roll or a score is worked out once, saved, and only then shown. So closing the app never
  gives a second roll. Only holding a die shows at once, because there is no luck in it and quick taps must all count.
- **When saving fails, the game waits.** It keeps the same step, does not show it, and tries again every 10 seconds or when asked, also after the last
  score. There is no way to play on without saving, because then a restart would give another roll. A new game needs working storage too.
- **After a roll or a score nobody can act for a moment**, so a double tap does one thing. In that pause
  `scoredBy` says whose score it was. Bots play only while someone listens. `rolling` says how long
  nobody can act. A screen that starts its dice late lets them finish, and offers nothing before they lie still.
- **A screen says how long the dice of a person roll,** as `rollMs` next to the action. It is not part of the action and never saved, because it only says how this device shows a roll.
  The session keeps it between 900 and 2500 ms, and the view gives it back as `rollMs`, so that dice, sound and the wait have one length. A bot always takes 900 ms.
  **Online the server must never use the `rollMs` of a client,** least of all for its time limits. How long you see the rolls of others is for step 2 to decide.

## IndexedDB

We killed Chromium on a computer right after a write, 6 times with each kind of storage. `localStorage` lost all 6, IndexedDB none. It also has room for thousands of
games, and should work the same in the Android app, which #12 tests.

- **Every change is one transaction:** it reads the stored game, decides, and writes. That covers a save, a start and the last score. Writes ask for
  `strict`, and count only at `complete`.
- **After 5 seconds without an answer** the game says that there is a problem and aborts. It still waits for the real end, because a late write may
  count. So there are never two saves at once.
- **Two tabs:** a save happens only if the stored game is the one that this session knew, or wrote itself. Otherwise this tab stops with `elsewhere`.
- **The database is opened without a version number**, so that an older app can open what a newer one made. That happens when Android goes back to the
  last working version. If our stores are missing, that counts as `newer`. An app that must change the stores adds to them.
- **Opening and starting give up after 10 seconds for each thing they wait for**, if the storage does not even answer that it stopped. If that write still
  comes through, the new game is simply there the next time, and `start` says `game-on`.
- **The browser is asked to keep the storage only for an app on the home screen.** Firefox shows a question for that. See [0013](0013-offline-and-online.md).
- It closes when another tab wants to change it, and opens again at the next use. Its name does not contain the name of the app.

| Store | Key | Holds |
|---|---|---|
| `current` | `game`, `savedBy` | The game to go on with, or the last one that ended, and which session wrote it |
| `finished` | the `id` of the game | Every finished game, once |
| `set-aside` | a number that is used once | Games that made way for another one before they were over, as they were |

The last score writes to `current` and `finished` together. So a game is finished exactly once, whenever the app closes.
On Android every finished game is also in a file, because a web view can lose all of this: see [0017](0017-second-copy.md).

## The saved game

One shape, `SavedGame`, for a game that is on and a finished one: the seats, who is "you", the state of the rules engine, every roll, and the times.

- **Every roll is five characters**, such as `--3-6`: two dice fell, and three were held. With the row of each turn, all statistics in the spec follow from
  it. A game of three takes about 3 KB.
- **The time played** counts each gap between two actions up to 5 minutes, and nothing while the app was closed. Otherwise a game that was left
  for a night would be the longest.
- **Of a finished game, reading checks only the structure.** It asks neither `readGame` nor the rules if the points are possible, and never plays the
  game again. Otherwise a later change of a rule would drop old games from the statistics. A game that is on does go through `readGame`, because it
  is played on. If a new rule makes it impossible, it counts as broken and is set aside. The bot levels and the highest number of players are checked in both,
  so a level that was once saved must stay known.
- **A new field raises `version`**, and every later version must still read the older ones. `version-1-going.json` and `version-1-finished.json`
  next to the code are such games. They never change. Step 2 will add to a turn that a stand-in played it, as version 2.
- **A game that is broken or newer is never removed.** `open` says so, and only after that another game sets it aside.

## A game that was set aside

A phone that went back to an older version sets aside what it cannot read. Later a version comes that can. So every time that the app opens, it looks again.

- **The start offers it, and only a tap takes it back.** The app never opens it by itself, and the big button stays "Go on" or "Play".
- **Nothing ends.** A game that is on changes places with it, and is the next one on offer. So nothing has to be asked. That is the only way that a game that
  can be read is set aside. A game that is over simply makes way, because it is in `finished` too.
- **It moves in one transaction, which first looks if it is still there.** So a game is never in two places. Otherwise it could end twice, and the second end would replace the first.
- **One at a time, the one that waits longest.** What makes way goes to the end of the line, so each comes up. More than one is rare, and a list would need a page.
- **What still cannot be read stays where it is,** and hides no other game. The same for a finished one.
- **The offer never holds up the last game.** Both are read at the same time, each with its own limit. Without an answer there is no offer until the app reads again.
- **The shape of what is saved did not change.** Older versions never read this store.
