# How the game works

The official rules, with one option of our own: saved rolls. Agreed with the owner on 2027-01-01.

## A turn

- 2 to 6 players, or one person alone. A game has 13 rounds. Everyone takes one turn in each, in seat order.
- A turn has 3 regular rolls. The first one rolls all five dice and cannot be skipped.
- After a roll, a player may hold any of the dice, also ones that they let go before. The next roll rolls the others. With all
  five held there is nothing to roll.
- After any roll, a player may stop and choose a score row. That ends the turn. Every turn fills exactly one empty row, if
  need be with 0. A filled row never changes.

## What a row is worth

| Row | Needs | Points |
|---|---|---|
| Ones to Sixes | nothing | the sum of the dice with that number |
| Three of a kind | 3 or more the same | the sum of all dice |
| Four of a kind | 4 or more the same | the sum of all dice |
| Full house | 3 of one number and 2 of another | 25 |
| Small straight | 4 in a row | 30 |
| Large straight | 5 in a row | 40 |
| Yahtzee | 5 the same | 50 |
| Chance | nothing | the sum of all dice |

When the dice are not what a row needs, it is worth 0. Five the same is not a full house, except as a joker.

**Upper bonus:** 35 points once for 63 or more in the upper half.

## More than one Yahtzee

- **Extra Yahtzee:** every Yahtzee rolled when the Yahtzee row already holds 50 gives 100 points on top. It counts when the
  score row is chosen. If that row holds 0, there are no 100 points.
- **Joker:** when you score a Yahtzee and the Yahtzee row is filled, with 50 or with 0, you must choose like this:
  1. The upper row of that number, if it is empty.
  2. Otherwise any empty row in the lower half. Full house gives 25, Small straight 30 and Large straight 40. The others give
     the sum of all dice.
  3. Otherwise any empty row in the upper half, for 0.
- While the Yahtzee row is empty there is no joker, and every empty row may be chosen for what it is normally worth.

## The end

The highest total wins: all rows, the upper bonus and the extra Yahtzees. With the same highest total, those players all win.

## Saved rolls

An option before the game, off by default. It holds for everyone in the game, also for bots.

- Regular rolls that you do not use in a turn are added to your saved rolls when you choose your score.
- When the 3 regular rolls of a turn are gone, you may use saved rolls, one at a time and as many as you have.
- There is no maximum. They are yours alone, and worth nothing at the end.

## Bots

They get the same fair dice as everyone, and know only what is on the table.

- **Easy** plays casually. It goes for what it sees, and misses chances that a beginner would miss too.
- **Medium** plays sensibly, but looks only at the current turn.
- **Hard** knows the odds and plans for the whole game: the upper bonus, extra Yahtzees, and when to save rolls.
