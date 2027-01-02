# 0012: What counts in the statistics, and that only games are kept

`src/stats/` counts finished games as pure functions. The page asks it again each time it opens, and after another filter.

## Only games are kept

- **Nothing that was counted is saved.** So a number can never differ from the games, and a mistake in counting is repaired by an update. Putting the
  games of two devices together (step 3) is only keeping each `id` once: no finished game ever changes. An online game can be there from two seats. Then it counts once, by the first 32 characters of the `id` ([0018](0018-online-games.md)). The second copy on Android already works like that ([0017](0017-second-copy.md)).
- **Quick enough without a summary.** 5,200 games of 2.3 KB took 0.3 to 0.5 s from tap to page in Chromium on a computer, once 0.8 s. With the processor 6
  times slower it took 0.8 to 1.1 s, and another filter at most 0.3 s. About half of it is reading. We did not measure on a real phone yet (#13).
- **`src/stats/` says itself what it needs of a game,** because it may not import the session. The page gives it saved games, so the compiler fails when they no longer
  fit. What a roll such as `--3-6` means is not something that a type can tell. So `src/ui/stats/count.test.ts` plays real games and compares, and counts the oldest saved game
  by hand.
- **The bonus, the winner, what is a Yahtzee and how rolls are saved are those of today.** The first three come from `src/game/`. Saved rolls are added up here once more, because a
  finished game keeps only what was left at the end. A change of a rule would count old games again. Whoever changes one decides here what happens to them.

## What counts

Only games with a "you", and only what that person did. What a stand-in did online is not yours: [0018](0018-online-games.md) says how those games count. All of this is within the filter, as if there were no other games. So "now" in a streak is the last game that the
filter leaves.

| | |
|---|---|
| Won | You are one of the winners. A shared win is a win |
| Against | Who else played: only bots, only people, or both |
| Streak | In the order in which the games ended, then by `id`. Games alone are skipped |
| Hardest bot beaten | In a game that you won, and the bot did not win with you |
| Times | Of the whole game, also the turns of others. Not of games alone: `statisticsOf` decides that in one line |
| Scores | Always apart for games with and without saved rolls. There is no number for both |
| Yahtzee | A turn that ended with five the same, in any row, also for 0 |
| Each number | Only dice that were thrown. A held die does not count again |
| Saved rolls | The most after a turn. Each game starts with none |

## The page

- **The graph has the colour of the text on the floor,** so every theme has enough contrast, also a new one. An open dot is a game with saved rolls. As soon as you have both kinds, every
  dot and the key say which, also when the last 20 are all of one. A dashed line is their average, and is not there when the 20 are of both kinds.
- **A screen reader gets the last games as a list.** There is nothing to tap in the graph.
- **The filter shows only if you have both kinds,** and starts at all games.
- **A share is 0% or 100% only if it is exactly that.** Otherwise it says "<1%" or ">99%".
- **When reading fails** the page says so and offers to try again. Games that this version cannot read, or that have no end, are counted in one line. If there are no others, the page is about them. Nothing is ever removed.
