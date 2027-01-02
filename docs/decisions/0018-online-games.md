# 0018: Online games in rooms

Live games for up to 6 people and bots, in a room that you enter by link or code. The owner decided on 2027-01-02 what the [spec](../spec.md) says about it. This is how it is going to work. So far only an empty `Room` is built (#64). An issue that finds out more changes it here.

## Can hardly change later

- **The `id` of a saved online game,** and that its first 32 characters are the game.
- **Who threw each roll and who chose each row** is in every saved online game. What was not written down can never be added.
- **The shape of `hello`,** and of the answer to an app that is too old. Every old app still has to understand that.
- **The class `Room`.** Cloudflare cannot go back to a version from before it, and taking it away would delete every room.

## Rooms

One Worker serves the web app and the rooms. Each room is one Durable Object with SQLite, called `Room`. It does one thing at a time, so two taps can never both win. Files stay free and never start our code ([source](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)). Only `/rooms/*` is ours. A path without a file now also reaches our code ([source](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/)), so that has to answer 404 with the headers of `public/_headers`. Cloudflare does not add those to what our code answers ([source](https://developers.cloudflare.com/workers/static-assets/headers/)).

- **Code:** 6 letters out of 24 that do not look alike, made by the server. The link is `/join#ABCDEF`. What is behind `#` is not sent to a server, so it is in no log.
- **`join.html` is a plain file,** like `get.html`, with its script in a file of its own. It goes to the start page with the code. It is no part of the app, and is not on the list of the service worker.
- **Waiting room:** the host sets the seats, bots, saved rolls and the time. People can join until the start. The host can remove someone until then. When the host leaves, the next person is host.
- **After the end,** "Play again" brings the same people back to the waiting room, with the same code. The next game gets a new id.

**Who decides what.** The server has the only real game. It uses `src/game/` and `src/bots/`. A client sends what it wants, and shows what comes back. Only holding a die shows at once, as on the device.

## Protocol

`src/protocol/`, JSON over one WebSocket. Every message is checked, and one from a client is at most 1 KB.

| From the app | |
|---|---|
| `hello` | protocol number, the seat's secret, a name, and why: to play, or only to get results |
| `setup`, `remove` | only from the host, and refused after the start. `remove` names a person by a number that never changes in that room |
| `start` | only from the host, with the id of the game before, or none. So an old tap never starts a second game |
| `hold`, `roll`, `score` | with the id of the game and the number of the turn and the roll. `hold` and `roll` say which dice are held, and never "the other way round" |
| `again` | with the id of the game that ended |
| `stand-in` | with the id of the game and the seat. Asks for a bot for someone who is away, when there is no time limit |
| `saved` | the id of a finished game that is now safe on this device |
| `leave` | with the id of the game, when one is on |
| `hurry` | |

| From the server | |
|---|---|
| `room` | everything: seats, who is host, who is away, the game, when this turn ends, the time of the server, and the step that was just done |
| `result` | the whole record of a finished game that this seat has not confirmed, with the id of the game and your seat |
| `no` | why something was refused |

- Every change sends the whole `room` (about 3 KB). Sending costs nothing ([source](https://developers.cloudflare.com/durable-objects/platform/pricing/)), and a client that missed something is right again with one message.
- An action for a game, turn or roll that is over is refused. So sending it again can never roll twice.
- A room's socket is `/rooms/<code>`. Making a room also goes through a WebSocket, `/rooms/new`. So the Android app needs no extra permission for another website.

**Fair dice.** `fairDie` with `crypto.getRandomValues`, in the server, only when a roll is asked for. Nothing is drawn ahead, sent ahead or logged. A roll is saved before anybody gets it: Cloudflare holds messages back until the write is done ([source](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/)). Bots get only the game, as now.

## Seats and coming back

- **The app makes the secret,** 128 random bits, saves it, and only then sends it in the first `hello`. So when the answer is lost, the next try finds the same seat. The server keeps only its hash. It is never in an address, a log or the backup.
- **A known secret that comes to play replaces its old connection,** also when the room is full. The old one hears "open somewhere else" and does not come back by itself, or two tabs would throw each other out for ever.
- **The app tries again** after 0.5 s, then slower, up to every 10 s, and at once when it is back on the screen. It never asks `navigator.onLine` ([0014](0014-android-app.md)).
- **Away** is a closed connection, or no ping for 45 s. Cloudflare answers pings without waking the room ([source](https://developers.cloudflare.com/durable-objects/api/state/)). Who only gets results never counts as being there. A connection that only gets results replaces no connection, and the server closes it when it is done.
- **`leave` in a running game:** the seat stays, a stand-in plays at once, and the next person is host if needed. The start no longer offers the game, but the device gets its result later. The link brings you back to your seat.
- **When the last person who had not left taps leave,** the server plays the game to its end at once. So it counts.
- **When someone left and the others lost the connection,** the game stands still, so they can still come back. After 12 hours without a move the server plays it to its end. So leaving is never a way out, whoever else disappears. This is our own choice. It follows from what the owner decided: a game that you leave still counts.
- **Someone has left until they come back to their seat.**
- **Once the server has begun to play a game to its end, every action is refused,** also while it does it in pieces (see [Not tried yet](#not-tried-yet)).
- **Someone who was removed** cannot come back with their secret. A program could make a new one. Against that only a new room helps.

## Time and stand-ins

- The time is for a whole turn, and only the clock of the server counts. A turn starts 3 s after the last score, to see it land. A late action gets 1 s for the connection. `rollMs` is never sent.
- At the end of the time medium plays the rest of the turn, with the dice that are there.
- **You take over with any action, also `hold`, and also in the middle. Then you have what is left of the turn, and at least 20 seconds,** once in a turn. After that the stand-in finishes the turn, and your actions are refused until the next one.
- An action of yours for this turn takes over, also when it is for a roll ago. The action itself is then refused.
- A stand-in never uses a saved roll. It is asked as if there were none.
- Who is away, and whose last score was chosen by a stand-in, gets one after 10 s, so the others do not wait every round. This is only for games with a time limit. Who is there always gets the full time.
- **Without a time limit** there is no end after taking over either. When someone is away for a minute, the others can tap "Let a bot play", also again in the same turn. `stand-in` is refused when there is a time limit, or when that person was not away for a minute.
- **When nobody is connected, everything stands still,** also bots. What is left of the time is saved, and goes on when someone is back. It never starts again in full. Playing a game to its end is the exception.
- Bots wait as long as on the device. The tap to hurry counts for everybody.
- The roll of someone else always takes 900 ms on your screen. Your own takes as long as you chose.

**One alarm for everything,** because an object has only one ([source](https://developers.cloudflare.com/durable-objects/api/alarms/)): the turn, the next action of a bot, "away", a connection without `hello`, and forgetting. It is always set to the earliest. Every message and every alarm works out again from the saved room what is next, and writes only if the time changed. An alarm first looks at what is really due, because it can come late or twice ([source](https://developers.cloudflare.com/durable-objects/api/alarms/)). A timer would keep the room awake, and that is billed ([source](https://developers.cloudflare.com/durable-objects/platform/pricing/)).

## What is stored on the server, and how long

- **One row for the room, and one for each finished game.** 12 hours after the last move a running game goes. If someone left it, it is played to its end instead, and its result stays like any other. A finished game stays for 7 days from its own end, whatever happens in the room after it. After those 12 hours the room starts nothing new, and only hands out results.
- **A seat that comes back gets every result that it has not confirmed.** It sends `saved` only after its own storage says so. Results belong to the secret, so someone who left, or was removed before the next game, still gets theirs.
- **The room goes as a whole,** with `deleteAll()`, only when nothing in it is within its time. That also removes the alarm with our compatibility date ([source](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)). Only then is the code free.
- No logs of our own (`observability` off). New rooms are made close to the host, and cannot move later ([source](https://developers.cloudflare.com/durable-objects/reference/data-location/)).

## What is saved on the device

- **Its own database, `rooms`,** with several rooms: the code, the secret, your name, and which results are saved. An entry stays until the server answers that the room is gone. No other answer, no error and no 404 removes it. At the start the app asks for what is missing. A result that is already saved is confirmed again. The database with the games keeps its shape.
- **A finished game goes to the finished games as `SavedGame` version 2.** The server sends the complete record, with its own times. The app adds only `you` and `id`. Readers take versions 1 and 2. Games on the device stay version 1, so an older app reads everything but online games.
- **New in version 2:** that it was online, with `online: true`, and in each turn `rolledBy`, one letter for each roll, and `chosenBy`: `p` the person, `s` a stand-in, `b` the bot whose seat it is. This cannot be added later, so the record has it from the first game.
- **The `id` is the game's 32 hexadecimal characters, `-` and the seat.** So two people with one backup both keep their game, and it fits the rule for file names in [0017](0017-second-copy.md). **The first 32 characters are the game,** everywhere and for ever.

**Statistics.** "Played yourself" means that you chose the score.

- A loss is a loss, also in a game that you left. A win counts if you chose your last score yourself. Otherwise the game counts as played, not as won or lost, and the streak goes on.
- If everybody leaves, the server plays the game to its end, and it counts like any game that you left.
- Numbers that came up: only the rolls that you threw. Rows, zeros and Yahtzees: only where you chose the score. Saved rolls used: only by you.
- Scores: only games in which you chose every score.
- If one game is there twice, it counts once: the seat with the most scores chosen by a person, and otherwise the first seat. Both stay saved.
- All of this is counted anew each time, so it can change later.

## Strangers and cost

- **Per connection:** 20 messages in 10 s, 1 KB each, and a valid `hello` within 10 s. **Per room:** 6 people and 12 connections. A code that does not exist writes nothing.
- **A row is written only when something changed.** At most 40 `hold` in a turn are taken. One that is refused harms nothing, because `roll` says what is held. A room may write 10,000 rows in 24 hours. Above that it takes no changes in the waiting room and no new game, but a game that is on can always end, because a turn can only cost so much.
- **Per internet address:** 5 new rooms and 20 wrong codes a minute, with Cloudflare's rate limiter. It counts roughly, per location, and its page advises against addresses because people share them ([source](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)). So the limits are wide, and only for these two. If our plan does not have it, one object counts, only in memory. If one object has to count, it is a `Room` with a name that no code can have, never a second class.
- **We never store or log an address,** also not in that object. The rate limiter gets it as a key. Its page does not say how long Cloudflare keeps that. Cloudflare sees the address anyway.
- Only our own pages and `https://localhost` may connect. That stops other websites, not programs.
- **What stays possible:** someone who really wants to can use up the free limits of a day. Then online games stop until midnight UTC. Nothing is lost on the devices.

The free plan gives per day 100,000 requests to the Worker ([source](https://developers.cloudflare.com/workers/platform/limits/)), and 100,000 requests, 13,000 GB-s and 100,000 written rows for Durable Objects ([source](https://developers.cloudflare.com/durable-objects/platform/pricing/)). 20 messages count as one request. An alarm is a request, and setting one is a written row ([source](https://developers.cloudflare.com/durable-objects/platform/pricing/)). The limits are for the whole account. Over the limit on rows, no room in it starts until 00:00 UTC ([source](https://developers.cloudflare.com/durable-objects/platform/pricing/)).

| A whole game, estimated | Requests | Rows written |
|---|---|---|
| Six people, about 8 actions in a turn | about 150 | about 750 |
| One person and five bots | about 500 | about 1,050 |

So the rows end first, after roughly 95 to 130 games. Issue #68 counts them for real.

## Old and new versions

- **The protocol number** is in `hello`. The shape of `hello` and of the answer to an app that is too old never changes. The server speaks the newest and the one before, and that one for at least 90 days. Who is older sees "Update to play online", and everything else keeps working. Fields that someone does not know are skipped.
- **An app that is newer than the server,** for example after the server went back, sees "Online games are being updated. Try again in a few minutes", and tries again by itself. Its rooms and secrets stay.
- **A saved room has a version,** and new code reads the one before. **Older code never changes, overwrites or deletes a room that newer code wrote,** also not in an alarm. It answers "being updated", and sets the alarm an hour later, so the room is not forgotten for ever.
- The web app and the server go online together. The Android app comes after that. Its release command checks that the server online knows its protocol.
- Rooms that sleep wake up in the new code, and busy ones change within 5 minutes, which can cut connections ([source](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/)). The app then just comes back.

**How they reach it.** The web app: the same address, so `connect-src 'self'` stays. The Android app: `wss://` and the host of `homepage`. `scripts/android/web.ts` adds that one address to its policy. A link opens the Android app through an App Link: a new Android side, and `/.well-known/assetlinks.json` on our site with the app id and the fingerprint of the app key. Both are public. Without the app, the link opens the web app, and you can play at once. On an iPhone a link always opens Safari.

## The first version with rooms

Cloudflare cannot go back past it ([source](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/)). The owner knows that, and that it goes on the address of the live web app. So it contains nothing but an empty `Room`. Later versions can go back to that one, and older code sets the alarm an hour later. So the empty `Room` already does that, or the names in later rooms would stay there for good.

1. Publish `main` as it is, and compare it. Then any trouble after it comes from the next step.
2. Merge only the empty room server, and publish only that. Nothing else is merged in between.
3. Before that, `scripts/online.ts` and the browser tests run against `wrangler dev` with the new settings.
4. **The way forward is ready before it goes online:** `ROOMS` in `wrangler.jsonc`. With `"off"` our code answers 404 to everything, so only files are served, and the class, its binding and its line in `exports` stay. An alarm of a room then plays nothing and deletes nothing either: it only sets itself again. `tests/e2e/rooms.spec.ts` always tries the switch too. Taking the class away would be a second change that cannot go back.
5. Publish the same commit once more, and go back one version with `publish.yml`, which can be started for that. Compare after both. That proves online that going back works again.

What to do at each step is in [releasing](../releasing.md#once-the-first-version-with-rooms).

## Also decided

- One person for each device in a room. Two on one phone can come later: the protocol gives a connection a list of seats.
- Who comes after the start cannot watch or join. They can join the next game.
- No chat and no reactions. Names as on the device: 12 letters, and a second Anna may be Anna too. Invisible characters are removed.
- No new packages. The rules of a room are plain functions with tests. The real thing is tested with `wrangler dev`, which the browser tests already use. `wrangler types` gives the types. `src/server/` gets its own `tsconfig`.
- Recording the rolls of a turn moves from `src/session/` to `src/protocol/`, because the server needs it too and may not import the session.

## Not tried yet

We read Cloudflare's pages on 2027-01-02, and tried nothing there.

- **If our key may add a Durable Object.** "Editor" for one Worker [may deploy it](https://developers.cloudflare.com/workers/authorization/), and Durable Objects [have no roles of their own](https://developers.cloudflare.com/workers/authorization/durable-objects/). No page says it in so many words. Otherwise it has to be "Admin", still for only this Worker.
- **If our plan has the rate limiter,** and how late alarms come.
- **If hard is quick enough.** One page gives a Worker on the free plan [10 ms of computing](https://developers.cloudflare.com/workers/platform/limits/) for a request. Another gives a Durable Object [30 s](https://developers.cloudflare.com/durable-objects/platform/limits/), and also says that it has the limits of a Worker. Playing a game to its end at once asks the most, because it has many decisions. **The way out for that:** the server does it in pieces, one turn for each alarm. If 10 ms is too little for even one decision, hard plays only on the device.
- **How long the rate limiter keeps an address.** Its page does not say.
