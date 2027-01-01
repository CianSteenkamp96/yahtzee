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
  the left. From 1000 x 700 all cards stand side by side, with rows of 44 px.

## Tests with known dice

The app has no way to choose a roll, not even a hidden one. A browser test replaces `crypto.getRandomValues` in its own browser before the app loads.
`dev/game.html` shows states that are hard to reach. It is not in the built app.
