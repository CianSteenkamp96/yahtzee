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
- **Before the game:** saved rolls on or off. Off by default.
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
- **Dice sounds:** wooden table, felt, leather cup, glass, arcade, or none. Real recordings. You hear one when you choose it.
- **How long the dice roll:** short, longer or long, from 0.9 to 2.5 seconds, for the throws of people. Bots keep the short one. Dice, sound and vibration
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

How it works is in [0018](decisions/0018-online-games.md). Decided with the owner on 2027-01-02.

- Live rooms for up to 6, people and bots. Everybody can make one, and you join by link or code. There is no list of rooms. No strangers.
- A name without an account. Two people may have the same one.
- The host picks the time for a turn: 30, 60 or 120 seconds, or none. 60 by default.
- When time runs out, a medium bot plays that turn as a stand-in. You take over again at any moment. Then you have what is left of the turn, and at least
  20 seconds, once in a turn.
- A win counts for you only if you chose your last score yourself.
- **An online game that you leave still counts,** by the same rule. A stand-in plays on for you.
- The server rolls the dice and forgets a game that is not finished 12 hours after the last move. A finished one stays there for 7 days, also when the group plays again, so that everybody gets it.
  Results go into each player's own statistics.
- One game on two of your own devices counts once after a backup. Both stay saved.
- Everyone sees their own look, theme and dice.
- No groups and no leaderboards. No chat.
- **Privacy:** our server keeps the names and the game as long as the room exists. It writes no logs and never keeps internet addresses. Cloudflare, which runs it, sees those, and whoever manages our
  account there could look into a room. The result, with everyone's names, stays on the device of each player. "About" says this in a few lines.
- **Everybody gets online games only after the owner tried them with friends and said yes.** Until then the parts that are online are hidden.

Our own choices, which follow from these. The owner has not said yes to them yet:

- When the last person leaves a game, the server plays it to its end. It also does that when someone left and the others did not come back for 12 hours, instead of forgetting that game. Otherwise a game that you
  leave would not always count.
- A stand-in never uses your saved rolls.
- In a room without a time limit, you also have no limit after taking over from a stand-in.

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

None for steps 1 and 2.
