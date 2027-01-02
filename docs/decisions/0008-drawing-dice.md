# 0008: Dice drawn with CSS, and a throw that only shows the result

`src/ui/dice/` has one die, `DieView`, and one throw, `useThrow`. Both looks use them and only decide where the dice lie.

- **CSS and small SVG patterns, no pictures and no library.** Nothing to download or to credit, and sharp at every size. The browser
  moves the dice by itself, so a throw stays smooth while our own code is slow.
- **A die that tumbles is a cube of six faces. At rest it is one flat face.** The cube is first turned so that the result is in
  front. The throw turns it more, and back to exactly that. So a path cannot decide a result: it does not know the number.
- **The path is measured from where the die lies.** That is why one throw serves a row and a tray. The middle of a die stays
  within `REACH` of that place, and everything lies still after `THROW_MS`. That is the short throw.
- **A throw comes from one side, and in a short one a die hits the table within a quarter of its size from its place.** So dice do not land on each
  other or on the rim of the tray.
- **Each colour has one colour of pips, in every theme.** So white dice in Cobalt and Ocean have nearly black pips, not the dark
  blue of the mock-ups. Pips have a contrast of at least 3 to 1 on every kind of dice and every floor. A browser test measures it on the screen.

## Dice that roll longer

Someone can choose how long the dice roll: short (0.9 seconds), longer (1.6) or long (2.5). `ROLL_MS` has the times. A bot always takes the short one.

- **A longer throw is worked out backwards,** in `roll.ts`: from dice that lie still to dice that fly in. So they end exactly where they have to. A die turns as far as it rolls,
  and its height follows from how it stands on the table. It gets no numbers, so it cannot know or decide a roll.
- **On the way, dice that meet and dice that reach the edge bounce apart.** They cross only while they fly in. Going through each other on the table, which nobody minds in 0.9 seconds, would
  show in 2.5. Their corners do come over each other while they roll, never where they lie. Eight tries at most, and eight more after each time that dice are tossed. Of those that are as calm the one with the most room wins. That takes a few milliseconds, and about a fifth of a second in a browser slowed 20 times.
- **A die comes from a side where it has room.** Between two others it would only shake in place, and you would feel nothing of it. Of the dice that roll along one line, at least one leaves it. Of the eight tries, the one in which
  the fewest dice shake wins. A die shakes when it turns back eight times in any half second, also when it rolls on later.
- **Chance twists each die on its way,** a quarter to the left, a quarter to the right or not at all: when it bounces back, and once just before its end. Without the first it turned back exactly as it came, so each time it came over its own place it showed
  the number it ends on, always as long before its end. Without the second a die that rolls straight on mostly showed 7 minus that number half a second before its end. Now, before the last quarter of a second, neither the number that a rolling die ends on
  nor 7 minus it is in front at a fixed moment in more than about half of the throws.
- **Dice that roll side by side come over each other, and that stays so.** A die on its edge or at an angle takes up more room than one that lies flat. Measured in the last 0.4 seconds of each die, over 2,000 throws of each
  length with all five dice. The numbers are how far one die covers another, where 1 is a whole die. In one row, at 360 x 640, the deepest moment of a throw is mostly about 0.35 and at most 0.5. In two rows, at 430 x 932, it is mostly about 0.42 and at most 0.6. It lasts about 0.3 seconds. The twist just before the end hardly matters for that: without it
  this was 0.33 and 0.4. It only adds something for a die that rolls between held dice in one row. There its corners come mostly 0.08 over the dice beside it, for about 60 milliseconds, and at most 0.13, for a quarter of a second. In two rows that is 0.03. In pictures of the worst
  throws it looks like one die that rolls just in front of another. With less of it, dice would have to lie further apart, or twist less by chance and so tell more about the roll.
- **A die that no try gives room is tossed.** It falls on its own place and jumps there until the others lie still too, with a knock each time. It lands on an edge and goes on over it, and only the last time flat, so at the top of a jump it needs the least
  room. It goes over along one line, the one between the dice beside it, and in each jump it also twists a quarter to the left, a quarter to the right or not at all. Chance decides that, because without it the same number would always be in front so many jumps
  before the end, and that would tell the roll. With a twist its corners come up to a quarter of a die further out for a moment, just over the dice beside it. Jumps last about a quarter of a second and are low, so that Studio does not cut off its top on a phone of 412 wide. In practice it is nearly always
  the middle one of three on a phone, with held dice on both sides and below. With none held, every die rolls.
- **In Studio a die may come closer to the sides than half its diagonal.** Without that, a phone of 412 wide has no room for three dice in a row. So the middle of a die in the air can come to about 0.38 die from the side, and of one at an angle up to
  0.3 die is cut off there for a moment. That is fine in a throw.
- **Each look says what its dice land on,** as a `Ground`: where they lie for this new roll, and the edge. Lounge asks `lieOf` and has held dice on the rail, out of the way. Studio measures the
  dice on the screen, because the style sheet chooses between one row and two. Held dice there are in the way, and the others bounce off them.
- **With less motion it is always the short time,** because nobody should wait for dice that do not roll.

## A roll

- `hits` says when a die lands, for sound and vibration. See [0011](0011-sound-and-feel.md).
- Give `useThrow` a `roll` that changes only when a roll happened, also a saved one, in the same render as the new dice.
- Always show five dice, also blank ones before the first roll. A die that appears during a throw lies still.
- The session refuses actions during a throw. The dice do not check that again.
- While a die moves, its name says "rolling", so a screen reader does not tell the number early. A screen that reads out the whole
  roll waits for `throwing` to end.

## A parent

- It sets `--die-size`, and never in `em`. The sizes inside a die are in `em`, and in Firefox an `em` grows with larger text. So `--em-scale` of `.app` takes that out again.
- It sets `--die-shadow` and `--die-mark` from the theme. It gives the angle to `DieView` and never turns a die itself.
- All shadows lie below all dice. For that the five dice share one stacking context: `isolation: isolate` on what holds all of them,
  and nothing around a single die that makes its own, such as `transform`, `opacity`, `filter`, `will-change` or a `z-index`.
- Dice in flight reach outside the place where they lie. `overflow-x: clip` on the area of the dice keeps the page from getting
  wider, and a phone from zooming out. It makes no stacking context.
- A die stays the same element when it moves, for example to the rail. Otherwise it loses the keyboard focus.
- Where the place already shows that a die is held, `--die-bar: transparent` hides the bar under it.

## Known limits

- Dice can pass through each other in flight, and anywhere in a short throw. They do not touch where they lie, if the parent gives them room.
- `DieView` needs a colour and a material that exist. Whoever saves a choice checks it when reading, and takes the theme's dice when
  it is unknown.
