# 0009: How the game screen is split

Two looks show the same game. We do not want to fix every mistake twice.

- **`src/ui/game/` knows everything except where things go.** `tableOf` turns the view of a session into a `Table`: which card shows, what each row
  says and is worth, the sign, the line and what the big button does. It is a pure function, so most tests need no browser.
- **A look gets that `Table`, how the dice look and fly, whether to celebrate, and six functions** (`LookProps`). It also says where its dice roll: see `Ground` in [0008](0008-drawing-dice.md). It only places and draws, and never asks the
  rules or the session what is allowed.
- **Nothing gives a roll away.** While the session rolls or dice still move, rows have no worth, the line is empty and a screen reader hears nothing.
  The dice are on the page all the time, also out of sight, because a die that appears during a throw does not fly.
- **The card is always of the player whose turn it is**, also of a bot, and for a moment of whoever just scored. One rule serves every mix of people and bots.
- **Passing the phone costs no tap.** The sign says to whom, and that person's first tap is the roll. There is nothing to hide in Yahtzee.
- **Who is "you" does not change what the screen says.** Only who plays without other people is called "You": in sentences, and as a name if none was typed. See [0010](0010-menus.md).
- **The screens fill the window and never scroll**, from 360 x 640. Dice take the room that is left. From 800 px wide and wider than high, the dice are on
  the left. The page scrolls when the bars of a phone take so much that in Lounge a die would get under 44 px, or in Studio lie under the button. In Studio the dice and the button stay in view then, and the rows scroll behind them, but not on an upright screen lower than 500 px: that would leave a row or two of the card. It also scrolls with [large text](#large-text). In Studio, from 1000 x 700, all cards stand side by side, with rows of 44 px. Lounge shows everyone's total and one card.

- **A game that opens puts the focus on the name of the player**, its title, as every page does. Then the status says whose turn it is. Not on the big
  button: who holds Enter on "Play" would roll.
- **With Tab the big button comes after the rows**, because that is the order of use. So in Studio with all cards it stands after them in the page, and a grid
  puts it on the floor. In Studio on a smaller window the dice come between them.

## Large text

A phone or a browser can make text larger, and only text: everything else keeps its size. Nothing in CSS tells us. So `src/ui/large-text.ts` measures a
hidden letter, and `.app` gets two classes and the size as `--text-scale`. All their rules are in `src/ui/large-text.css`, also those for the pages around the
game. Without the classes none of them counts, so the normal layout cannot change by accident.

- **Up to 130 %, a game keeps its layout.** It fits from 360 x 640 without scrolling. The screen after a game may scroll. Names of others stay as large as they
  were, so that they are not cut shorter, and so do six cards side by side. Points are never cut or broken into lines. On the other pages words break into lines.
- **Above 130 % everything stands below each other, and the page scrolls.** The big button stays in view at the bottom, in Studio with the dice. Only in
  Studio on an upright screen lower than 500 px it scrolls along, because the dice and the button would take most of it. In all scorecards the name of a row stands
  above its points, and the names of the players stay in view.
- **Two or three names are in full.** With more players the others get their short names, as at the normal size. The title is the name of who plays, and breaks into lines.
- **Big titles and totals stay as large as they were.** They are larger than most text at 200 % already, and would not fit.
- **The bars of a phone never lie over the big button,** and what scrolls stops below the clock.

Where the page scrolls, also at the normal size, **it moves back to the dice** when a person rolls, and to the name and the dice when the turn of a person begins. So nobody
misses a roll who scrolled down to a row. Not for a bot: who reads their card while bots play goes on reading. And never so far that the big button someone just used leaves the screen. `src/ui/game/use-dice-in-view.ts` does that. With less motion it jumps.

## Safari's engine and Firefox

`tests/e2e/engines.spec.ts` holds what went wrong there and not in Chrome. GitHub runs it in both for every pull request.

- **Nothing that has only a `min-height` is centred with `align-content`.** WebKit then works as if it had no height, and the dice lay on the big button.
- **In Firefox an `em` grows with larger text,** in other browsers it does not. So `large-text.ts` measures that too, as `--em-scale`. Divide by it where an `em` is a size on
  the screen, as for the dice. It is 1 everywhere else.
- **After a tap a button shows no ring, after a key it does.** WebKit shows one on what gets the focus by itself, as in a dialog. So `last-input.ts` remembers which of the two came last. A screen reader that presses a button counts as a key.
- **With the keyboard a page scrolls what has the focus clear of "Start" itself,** because Firefox leaves what is partly in view where it is.
- **No text of a game, or of the page after it, can be selected, and two quick taps never zoom,** because people tap the table to hurry a bot. Two fingers still zoom. Other pages let you copy.

## Where dice lie in Lounge

- **`lieOf` turns the `roll` of a `Table` into five places.** That text holds the id of the game, how many rows are filled, and the regular and saved rolls that are left. So every roll gives other
  places, and a reload, a hold or another look gives the same. Nothing extra is saved.
- **The text holds no dice.** So a place can never tell a number, also not one that is still to come.
- **Dice lie so far apart that they cannot touch, whatever their angle,** and the tray is always 5.2 dice wide, because the style sheet works out the dice from the tray. A layout that fits, fits on every screen.
- **All five always have a place,** held or not. So a die that is let go has one.
- **Tray and rail are one layer with the same five elements.** They move by `left` and `top`, never by `transform`: see decision 0008.

## Tests with known dice

The app has no way to choose a roll, not even a hidden one. A browser test replaces `crypto.getRandomValues` in its own browser before the app loads.
`dev/game.html` shows states that are hard to reach. It is not in the built app.
