# What we build

Agreed with the owner on 2027-01-01. The game itself is in [rules.md](rules.md), its looks in [design](design/README.md).

## Status

| Step | Result | Status |
|---|---|---|
| 1 | Play alone, against bots and on a shared phone, in the browser and as an Android app that updates itself | In progress |
| 2 | Play online with friends | Not started |
| 3 | Sign in with Google and back up to your own Drive | Not started |

## Step 1: on one device

- **Who plays:** you alone, or up to 6 in any mix of people on this device and bots. You choose names, bot levels and the
  order, and whose statistics this device counts. The last choice is remembered.
- **Before the game:** saved rolls on or off. Off by default. On the screen: "Save unused rolls".
- **Nobody has to search for these:** the start says who plays, how good each bot is, and has the switch. "New game" and the first part of the
  settings have all of it. It is one choice, and a change during a game is for the next one.
- **A game that was on** is still there after closing the app, a restart or an update.
- **Scoring:** the first tap selects a row, and the big button becomes "Score 15" to confirm. Another tap on another row
  selects that one. A setting makes one tap enough.
- **While you think,** every empty row shows what it is worth now. Rolls left and saved rolls are always visible.
- **Bots** roll visibly and at a pace that you can follow. A tap makes them hurry.
- **Look and themes:** two looks. Studio has Ember, Cobalt, Citrus, Blush and Night. Lounge has Wine, Felt, Ocean and Smoke. A
  new player starts with Studio in Ember. You can change it during a game.
- **Lounge tray:** all five dice always fit comfortably. Where they lie they never touch each other or the rim, whatever the throw, from 360 px
  wide. An automatic test checks this.
- **Dice:** they follow the theme by default. You can choose a colour and, separately, a material, which then stay with every theme.
  - Colours: ivory, white, black, red, orange, yellow, green, blue, purple, pink.
  - Materials: matte, shiny, wooden, marble, carbon, glass.
- **Dice sounds:** wooden table, felt, leather cup, or none. Real recordings. You hear one when you choose it.
- **How long the dice roll:** short (0.9 seconds), medium (1.6) or long (2.5). Medium is the standard, for the throws of people. Bots keep the short one. Dice, sound and vibration
  last equally long.
- **Vibration** on a throw of a person, not of a bot, on by default. **Shake to roll**, off by default. It never uses a saved roll, and never rolls
  five of a kind away.  Each has its own switch, which shows only where the device can do it.
- **How to play:** a short guide in the app.
- **Statistics**, always counted and kept on the device. On a shared phone only for "you".
  - Games: played, won and lost against people, bots and both, the current and longest winning and losing streak, longest
    and shortest game, total time, biggest table, hardest bot beaten in a game that you won. A shared win is a win. Alone there is
    nobody to beat, so those games count as played, and for Scores, Dice and Saved rolls. They do not count for the rest of this line, also
    not for the times.
  - Scores: highest, average, lowest, a graph of the last games, how often you get the upper bonus.
  - Dice: Yahtzees, most in one game, average for each row, how often you score a 0 in it, how often each number came up.
  - Saved rolls: most saved at once, and how many you use.
  - A filter: all games, without saved rolls, with saved rolls. High scores with and without are never mixed: with "all games"
    both are shown. With a filter, everything counts as if there were no other games, also the streak that goes on now.
- **On a laptop** the dice and everyone's scores are side by side. Phones are used upright.
- **Web:** works offline after the first visit and can be put on the home screen. A new version is used when nobody notices: with the
  start page open and the app hidden, or after closing it. On an iPhone the start advises to put it on the home screen first.
- **Android:** installed from our own page with a QR code. Then it updates itself from inside.

## Step 2: online

- Live rooms for up to 6, people and bots. You join by link or code. No strangers.
- A name without an account. Two people may have the same one.
- The host picks the time for a turn: 30, 60 or 120 seconds, or none. 60 by default.
- When time runs out, a medium bot plays that turn as a stand-in. You take over again at any moment. A win counts for you only if you
  played your last turn yourself.
- The server rolls the dice and forgets a room 12 hours after the last move. Results go into each player's own statistics.
- Everyone sees their own look, theme and dice.
- No groups and no leaderboards.

## Step 3: Google

- Signing in is optional and only for the backup: your name, settings, statistics and finished games, in your own Google Drive.
- Two devices with the same account get the same games: they are merged, never overwritten.
- Android backs up by itself after a game. In a browser, Google wants a tap about every hour, so it shows "Back up now"
  when there is something new.
- Our server never gets a key to anybody's Drive.

## Later, not now

- iPhone app. Until then iPhones play in the browser.
- Turns that can wait for hours. Groups and leaderboards. Other languages. Phones held sideways.
- The app stores. That needs another name first: see [0003](decisions/0003-name-and-sharing.md).

## Open questions

None for step 1.
