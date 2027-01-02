# 0010: The pages around the game, and how settings are kept

## Pages and going back

`src/ui/pages.ts` keeps one line of history. The browser's back button, the one of Android and the arrow on the page all use it. The address never changes.

| Page | How you get there | Back goes to |
|---|---|---|
| Start | Opening the app | Out of the app |
| New game | "Players and bots" on the start, "Start a game" in empty statistics, or "New game" after the end, in the place of that game | The start |
| Game | "Play", "Go on" or "Start", in the place of the setup | The start, which offers "Go on". Bots wait |
| Menu, All scorecards | In a game | The game |
| Settings, How to play | The start, or the menu in a game, in the place of that menu | Where you came from |
| Statistics | The start, or the end of a game | Where you came from |
| About | Settings | Settings |
| "End the game that is on?" | Starting a game while one is on | The page below it, and nothing ends |
| "Opening", "Cannot save", "Update first" | In the place of a page that waits for the storage | The page before that one. Only when the app opens, every page waits |

- **Going back never ends a game.** Only "End it and start new" does. "Keep playing" opens the game.
- **Opening the app shows the start, with "Go on" first.** So back means the same everywhere. It costs one tap after Android closed the app.
- **A dialog never comes back,** not through Forward and not after a reload. It belongs to a moment that is over, so we take one step back instead.
- **A late answer never moves you.** Who went back while a game was starting stays there, and the start offers that game.
- **Settings take the place of the game on the screen.** So a row that was only selected is no longer selected after it. Dice, held dice and points stay.
- **On a laptop the whole page scrolls, and the left half stays.** So the keyboard and the wheel work everywhere.

## Setting up a game

- **The next game is the same as the last one in the storage, unless someone changed it.** That change is `nextGame` in the settings, the only other thing that we keep.
- **The start, "New game" and the part "Game" in the settings show and change that one setup.** The last two with the same code, `game-choices.tsx`. Every change is kept at once, so going back
  loses nothing.
- **A change never touches the game that is on.** Every page with the choices says so. At the end, "Same game again" is then "Play next game".
- **`nextGame` has the `id` of the game that it comes `after`.** As soon as another game starts it no longer counts, also when that was in another tab or in an older
  version that does not know it. The app that starts a game also removes it.
- **A tab reads the settings again when it is shown, and when a game opens.** So it does not put back what was chosen in another tab.
- **The start has lines, no list of controls.** We tried everyone as a button with their level. With six players and a game that is on, that was a wall, and the switch fell off a small screen.
- **"Statistics for" is always on the page,** with "Nobody". It changes only when someone chooses, or removes that person: then it becomes nobody, also with one
  person left, because that can be a guest. Only when that one has no name it is them, because the page calls them "You". The start tells it too, unless you play alone and it is you.
- **Names never stop you.** An empty one becomes "Player 2", and the second Anna "Anna 2". A name has 12 letters at most, and 5 where there is little room.
- **A bot can have any name, so every sentence says "Bot Anna",** also for a screen reader, and elsewhere the robot stands next to it. Otherwise it could pass for a person.

## Settings

They are in `localStorage`, under `settings`: `version`, `theme`, `dice` (`theme`, or a colour and a material), `oneTap`, `sound`, `rollLength` (`short`, `longer` or `long`; `longer` is called Medium on
the screen), `vibrate`, `shake` and `nextGame` (`after` and `setup`).

- **Not in IndexedDB like the games,** because the first thing on the screen needs the theme, and `localStorage` answers at once. A change in the last seconds before
  the app is killed can be lost ([0007](0007-session.md)). For a colour that is fine.
- **Each field is read by itself.** An unknown theme becomes Ember, and unknown dice follow the theme. The rest stays.
- **What you choose for the dice plays at once,** with the same code as in a game: as long, as loud and with less motion the same few knocks. The next choice and leaving the page stop it.
  Where a roll length plays nothing you can notice, a line under it says why.
- **A field and its values never change their meaning.** Something new gets a new name. So every version reads what it knows from an older or a newer one.
- **The sounds `glass` and `arcade` are gone.** Who had one hears the wooden table. No new sound may have those names.
- **Only what changed is written,** into what is stored at that moment. Fields of a newer version stay, and two tabs do not undo each other.

## The guide and "About"

- Every number of points in the guide comes from `src/game/`. A test compares the examples with the table in `docs/rules.md`. Nothing checks the other words, so
  read the guide again when the rules change.
- "About" also says if the app works without a connection now ([0013](0013-offline-and-online.md)).
- The version comes from `package.json`, and the credits are `CREDITS.md` itself. `vite.config.ts` puts both in the app, with the licence of every package in it. The build stops
  when a package has no line in `CREDITS.md`.
