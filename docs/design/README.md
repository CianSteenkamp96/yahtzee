# The looks

Mock-ups that you can play. Open a file in a browser. They show where things go and how they look and move. They are not code to
copy: their rules are a rough version, and they have no joker, no extra Yahtzee and no second tap to confirm.

| Look | Ember or Wine | Other themes | Laptop |
|---|---|---|---|
| **Studio**: white or dark, with big dice on a coloured floor | [studio](studio.html) | [Cobalt](studio-cobalt.html), [Citrus](studio-citrus.html), [Blush](studio-blush.html), [Night](studio-night.html) | [studio-laptop](studio-laptop.html) |
| **Lounge**: dice land in a round tray, held ones move to a rail | [lounge](lounge.html) | [Felt](lounge-felt.html), [Ocean](lounge-ocean.html), [Smoke](lounge-smoke.html) | [lounge-laptop](lounge-laptop.html) |

**What the owner said about them:** they love all the colours. In Lounge, the tray must be big enough for all five dice to lie
comfortably. In the mock-up it is a bit tight, so the app needs a bigger tray or smaller dice.

**Keep from the mock-ups:** the sizes of the dice and the total score, the colours, the fonts (Geist for Studio, Outfit for Lounge),
held dice that visibly move, scores that are worth something standing out, and saved rolls next to the roll button.

**Where the app differs from Studio's mock-ups, and why**

- The name of the player whose card shows is on top, because several people share a phone.
- Before the first roll, the floor says whose turn it is instead of showing dice.
- Low phones get one row of dice, so that six players fit at 360 x 640 without scrolling.
- The light end of the Cobalt floor is a little darker. White text on it was too hard to read.
- The bonus stands after Sixes on a laptop too. Dice and themes follow [0008](../decisions/0008-drawing-dice.md): one colour of pips for each dice colour.

**Where the app differs from Lounge's mock-ups, and why**

- The tray is bigger, and five dice have room in it, as the owner asked. At 390 x 844 it is 358 px instead of 306.
- The name of the player whose card shows stands in the corner of the tray, above the round. On a phone the round is only "8/13", because the name has the
  place of the word, and the bigger tray leaves no room for both. From 600 px wide, and for a screen reader, it says "Round".
- With four players or more, or three with long names, a pill has the name above the total. So they fit next to each other on a small phone.
- What needs to be said stands on the lower rim, where no die comes. Before the first roll the tray says whose turn it is.
- A row that you selected is light, with a line around it.
- A row that is still empty and gives nothing now is an outline without a dark ground. So a 0 that you scored looks different from one that you could score.
- The light in the middle of Felt and Ocean is a little darker. Small text on it was too hard to read.
- Names of rows are written in full from 1000 px wide, when the screen is wider than high.

The pages around the game and the statistics have no mock-ups. They use the same paper, floor and big button, and in Lounge the title and the dice lie in the tray.
