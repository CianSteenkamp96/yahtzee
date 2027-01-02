# The looks

The game screen has two looks: **Studio** and **Lounge**. Both show the same game. This page says what they look like and why. Every colour is in `src/ui/themes.ts`, and the exact
sizes are in `src/ui/studio/studio.css` and `src/ui/lounge/lounge.css`. To see them, run `npm run dev` and open `/dev/game.html`: it shows many moments of a game, in every theme.

**Who changes a screen** takes screenshots before and after, and compares them with each other and with this page. What looks different without a reason is a mistake.

## What the owner asked

- They love all the colours.
- In Lounge, all five dice lie comfortably in the tray.
- These stay: the big dice, the big total, the colours, the fonts, held dice that visibly move, scores that are worth something standing out, and saved rolls at the roll button.

## The same in both

- **One thing to do next.** One big button at the bottom, the full width of a phone, says it: "Roll", "Score 15" after a row is selected, or "Faster" while a bot plays. Three dots in it are the rolls that are left, and a used one is faint. When it waits for something else it is only an outline.
- **The name of the player whose card shows stands near the top,** because several people share a phone. Next to it, or below it, is the round.
- **Before the first roll of a turn there are no dice.** In their place, big words say whose turn it is.
- **What a row is worth now** stands on a filled shape in the colour of the theme. A 0 that you could score is thin and quiet. A row that the joker rules block has a lock.
- **Only one row can be selected.** Its colours turn around: the colour of the text becomes the ground.
- **A bot has a small robot before its name.** Names are cut short where there is little room.
- **Everyone's total is always on the screen.** A tap on the totals opens all scorecards, except in Studio on a laptop, which shows them already.
- **Digits are all as wide,** so numbers do not jump. Corners are round everywhere.
- **Five of a kind** makes the line with the dice big and throws confetti.
- **The screen fills the window and does not scroll,** from 360 x 640 with six players. When it does is in [0009](../decisions/0009-game-screen.md).

## Studio

Paper above, white or nearly black, with the scores in plain rows and thin lines between them. Below it a floor in one strong colour that runs to the edges, with big dice. The font is Geist.

| Theme | Paper | Floor | Dice |
|---|---|---|---|
| Ember, for who is new | white | orange-red | white |
| Cobalt | white | bright blue | white |
| Citrus | white | yellow | black |
| Blush | white | soft pink | deep pink |
| Night | nearly black | dark grey | mint green |

All of them are matte. The floor gets a little darker to the bottom. The lower end of Cobalt is dark enough for the white text on it.

**On a phone, from top to bottom:**

1. The name, "Round 8 of 13" in grey, and the menu on the right.
2. The total, 76 px high, or 60 on a low phone. To the right of it the others, small and grey, with their totals in 24 px. Three others or more are smaller, in lines of three.
3. The card in two columns. Left the six upper rows, with "Bonus 39 / 63" under Sixes. Right, in a wider column, the seven lower ones. A row is 46 px high, or 44 on a low phone. The points are on the right.
4. The floor, with one line of text, the dice and the button. They stay in view when the page has to scroll.

The button is nearly black with white text, and in Night the other way around. It has the saved rolls in it, as "2 saved".

**The dice** take all the room that is left: two rows, three above two. A low phone has one row, so that six players fit at 360 x 640. **A held die** rises a tenth of its size and gets a short bar under it. It stays in its place.

**On a laptop,** or any window from 800 px wide that is wider than high, the floor is on the left, over the full height, with the dice and the button. The rest is paper. From 1000 x 700 that has the cards of all players next to each other, each with its total on top, and the name and the round are on the floor. The one whose turn it is stands out. There the bonus also follows Sixes. On a smaller one it has one card in two columns, as on a phone.

## Lounge

A dark room with one warm or cool light on a round tray. Everything lies on one ground that is lighter around the tray and darkest in the corners. The tray has a thick rim that catches the light at the top left, and a deep shadow inside. The font is Outfit.

| Theme | Room and tray | Rim | Light colour | Dice |
|---|---|---|---|---|
| Wine | wine red | old pink | peach | ivory, with dark red pips |
| Felt | green | wood | cream | red |
| Ocean | deep blue | steel blue | ice blue | white |
| Smoke | warm grey | grey metal | light orange | orange |

All of them are shiny. The light colour is for the big button, what a row is worth, and the total of who plays. The middle of the tray in Felt and Ocean is dark enough for small text.

**On a phone, from top to bottom:**

1. A pill for each player with the name and the total. The one of who plays is light. With four players or more, or three with long names, the name stands above the total, so that they fit next to each other on a small phone.
2. The tray, as wide as the screen if the height allows it. Its corners are free, so the name and the round are on the left and the menu on the right. On a phone the round is only "8/13", because the tray leaves no room for the word. From 600 px wide, and for a screen reader, it says "Round".
3. The rail: five places for held dice.
4. The rows as tiles, with the name above the points: six for the upper rows, and two lines of four for the lower ones and the bonus. Long names are short there, such as "Sm. straight". They are in full from 1000 px wide, when the screen is wider than high.
5. The button. When saved rolls are on, they stand next to it in an outline of their own.

**What needs to be said** stands on the lower rim of the tray, where no die comes.

**The dice** lie in other places and at other angles after every roll, and never touch each other or the rim. The tray is always 5.2 dice wide. **A held die** slides to its own place on the rail, and there it is smaller and straight. That shows enough, so it has no bar.

**Three kinds of tiles** have to look different. What you scored has a dark ground. What is worth points now is filled with the light colour. What is empty and gives nothing now is only an outline, so that a 0 that you scored is not like one that you could score. A selected tile is light with a second line around it.

**On a laptop** the tray and the rail are on the left. The name, the pills, the tiles and the button are on the right. From 1000 x 700 the upper rows stand in two lines of three.

## How large things are

With three players, in px:

| Window | Studio: a die | Lounge: the tray | A die in it | A held die |
|---|---|---|---|---|
| 360 x 640 | 56 | 284 | 51 | 46 |
| 390 x 844 | 81 | 358 | 64 | 54 |
| 412 x 915 | 107 | 380 | 68 | 54 |
| 1280 x 800 | 126, the largest | 524 | 93 | 74 |

## Dice

A die is seen from above and a little from the front: a round square with a darker edge below it and a soft shadow on the ground. Whoever plays can choose another colour and material, which then stay with every theme. How they are drawn and how they
roll is in [0008](../decisions/0008-drawing-dice.md). Each colour has one colour of pips, in every theme.

## The pages around the game

They have one layout, in the colours of the theme, with the same paper, floor and big button. The floor is at the top with the title, and on a laptop on the left. In Lounge the title and the dice of the start lie in the tray, and on a laptop those of every page.
