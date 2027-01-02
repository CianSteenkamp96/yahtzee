# Glossary

Use these words in code, tests and on screen.

| Word | Meaning |
|---|---|
| Roll | Throwing the dice that are not held. The result is five dice. |
| Throw | The dice tumbling on the screen. It shows a roll that is already known. |
| Hit | A die that touches the table during a throw: when, and how hard. In code: `hits`. |
| Roll length | How long the dice of a person roll: short, longer or long. `rollLength` in the settings, `rollMs` in milliseconds. |
| Ground | What the dice of a throw land on: where each of them lies, and the edge. `Ground`. |
| Toss | What a die without room does in a longer throw: it jumps above its place and does not roll. `isTossed`. |
| Put down | What dice do instead of a throw when the device asks for less motion. `putDown`. |
| Hold | Keeping a die out of the next roll. It can be undone until the next roll. In code: `held`. |
| Turn | From the first roll until a score is chosen. |
| Regular rolls | The 3 rolls of every turn. `rollsLeft`. |
| Saved rolls | Regular rolls that someone did not use in earlier turns, when that option is on. `savedRolls`. |
| Round | One turn for every player. A game has 13. |
| Seat | A player's place in the order of play. In code the first is 0. `seat`. |
| Scorecard | The 13 score rows of one player, and their extra Yahtzees. `card`. |
| Score row | One of the 13 places on the scorecard, such as Fives or Full house. `row`. |
| Upper half, lower half | Ones to Sixes, and the other seven rows. |
| Upper bonus | 35 points for 63 or more in the upper half. |
| Extra Yahtzee | A Yahtzee when the Yahtzee row already holds 50. Worth 100. |
| Joker | A Yahtzee when the Yahtzee row is filled. It counts as a full house or straight, under the joker rules. |
| Worth | The points a row would give for the dice on the table. |
| Select, confirm | The first tap on a row, and the button that makes it final. |
| Setup | What is chosen before a game: the seats, who is "you", and saved rolls on or off. `setup`. |
| Start | The first page, with "Play" or "Go on". `start`. |
| Go on | Playing the game that was on. Only "End it and start new" ends it. |
| Menu | What you can do in a game besides playing. `menu`. |
| Step | One action that was done, with the game before and after it. In a saved game, `step` is how many there were. |
| Session | A game that is being played on this device. The screen talks only to it. `session`. |
| Hurry | Letting the bots play on quickly until it is a person's turn. On screen: Faster. `hurry`. |
| Finished game | A game that was played to its end. It is kept for the statistics. In code: `finished`. |
| Statistics | What is counted in your finished games. In code: `statistics`. |
| Alone | A game with one player. Nobody wins or loses it. `alone`. |
| Streak | Games won, or lost, one after the other. Games alone are left out. `streak`. |
| Second copy | The files in which the Android app keeps every finished game once more. Not the backup. `secondCopy`. |
| Set aside | Kept, but not used: a saved game that this version cannot read. `setAside`. |
| Blocked | An empty row that the joker rules do not allow now. `blocked`. |
| Bot | A player run by the app. Its level is `easy`, `medium` or `hard`. |
| Stand-in | A medium bot that plays for someone online who is away, left, or ran out of time. `stand-in`. |
| Take over | Playing your own turn again after a stand-in began it. |
| Outlook | The points that the rest of the game still gives on average. Hard reads it from a table. `outlook`. |
| Sign | The big words on the floor or tray between two turns, such as "Pass the phone to". `sign`. |
| Shared phone | A game in which people pass one device around. |
| You | The one person whose statistics this device keeps. `you`. |
| Look | How the game screen is laid out: Studio or Lounge. `look`. |
| Large text | Text that the phone or the browser makes more than 130 % as large. The screens then have another layout. `large-text`. |
| Theme | The colours of a look, such as Ember or Felt. `theme`. |
| Dice colour, dice material | What the dice look like. They follow the theme unless someone chooses. `diceColour`, `diceMaterial`. |
| Skin | A dice colour and a dice material together. In code: `skin`. |
| Sound set | What a throw sounds like, such as Felt or Arcade. It has ten knocks. `sound`. |
| Knock | One short sound of one die. |
| Speaker | What plays the sound of a throw. Not a player of the game. `speaker`. |
| Shake | Moving the phone back and forth to roll. |
| Tray | The round place where the dice land in Lounge. |
| Lie | The place and the angle of a die in the tray. They follow from the game and the number of rolls, never from the dice. `lie`. |
| Rail | The row of five places for held dice in Lounge. |
| Floor | The coloured lower part with the dice in Studio. |
| Version | One state of the whole app. A browser stores it as a whole, or not at all. |
| On trial | A version of the Android app that has not been ready on this phone yet. `isTrial`. |
| Ready | The page of a version is drawn, and the storage answered as well as before. Then it can stay. `ready`. |
| Going back | The last version that was ready runs again, because the one on trial did not start. |
| Android side | What only an APK can change: our Java, Capacitor and their settings. It has its own number. `side`. |
| Update key, app key | What signs a new version, and what signs the APK. The second can take the place of the first. |
| `latest` | The signed list on our site with the newest version. |
| Reset | What a list says after the update key was stolen: what came with that key goes. Only the app key can sign it. `reset=yes`. |
| Search | Asking our site for a new version. On the screen it is "look for", but in code Look is how the app looks. `search`. |
| Service worker | The part of the web app that keeps its files on the device, so it works without a connection. |
| Quiet moment | When a new version may take over: the start page is open with nothing going on, and every game and setting is saved. In code: `isQuiet`. The app also has to be hidden, and the only tab. |
| Publish | Putting a version of the web app online. |
| Release | A version of the Android app that the owner signs and puts online. |
| Rehearsal | Before a release, a real old app takes the new version in an emulator, with a game that has to stay. `rehearse`. |
| Practice | Making releases with throwaway keys and nothing online. `practise`. |
| Room | Where people play online together, one game after the other. From step 2. `Room`. |
| Code | The 6 letters that let you into a room. The link has them too. `code`. |
| Waiting room | The room before a game starts. The host chooses the seats, and people can still join. |
| Host | Who made the room and sets its rules. When the host leaves, the next person is host. `host`. |
| Secret | What proves that a seat in a room is yours. The app makes it, and never shows it. `secret`. |
| Away | Someone in a room without a connection. `away`. |
| Leave | Going out of a room on purpose. The seat stays, and a stand-in plays on. `leave`. |
| Record | Everything about one online game, from the server: every roll, who threw it and who chose each row. `record`. |
| Result | The record of a finished game, on its way to the devices of its players. `result`. |
| Confirm a result | Telling the server that a result is safe on this device. `saved`. |
| Protocol | What the app and the server can say to each other. It has a number. `protocol`. |
| Backup | The copy of your data in your own Google Drive. From step 3. |
