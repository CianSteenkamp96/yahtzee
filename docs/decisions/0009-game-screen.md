# 0009: How the game screen is split

Two looks show the same game. We do not want to fix every mistake twice.

- **`src/ui/game/` knows everything except where things go.** `tableOf` turns the view of a session into a `Table`: which card shows, what each row
  says and is worth, the sign, the line and what the big button does. It is a pure function, so most tests need no browser.
- **A look gets that `Table`, how the dice look and fly, whether to celebrate, and five functions** (`LookProps`). It only places and draws, and never asks the
  rules or the session what is allowed.
- **Nothing gives a roll away.** While the session rolls or dice still move, rows have no worth, the line is empty and a screen reader hears nothing.
  The dice are on the page all the time, also out of sight, because a die that appears during a throw does not fly.
- **The card is always of the player whose turn it is**, also of a bot, and for a moment of whoever just scored. One rule serves every mix of people and bots.
- **Passing the phone costs no tap.** The sign says to whom, and that person's first tap is the roll. There is nothing to hide in Yahtzee.
- **With several people on one device, `you` is nobody.** Otherwise the statistics of its owner would get the games of others. #8 can let the owner say who they are.
- **The screens fill the window and never scroll**, from 360 x 640. Dice take the room that is left. From 800 px wide and wider than high, the dice are on
  the left. In Lounge the page scrolls when the bars of a phone or larger letters take so much that a die would get under 44 px. In Studio, from 1000 x 700, all cards stand side by side, with rows of 44 px. Lounge shows everyone's total and one card.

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
`dev/game.html?real&theme=wine` is the app itself in another theme, for as long as the app has no settings (#8).
