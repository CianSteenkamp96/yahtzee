# 0008: Dice drawn with CSS, and a throw that only shows the result

`src/ui/dice/` has one die, `DieView`, and one throw, `useThrow`. Both looks use them and only decide where the dice lie.

- **CSS and small SVG patterns, no pictures and no library.** Nothing to download or to credit, and sharp at every size. The browser
  moves the dice by itself, so a throw stays smooth while our own code is slow.
- **A die that tumbles is a cube of six faces. At rest it is one flat face.** The cube is first turned so that the result is in
  front. The throw turns it more, and back to exactly that. So a path cannot decide a result: it does not know the number.
- **The path is measured from where the die lies.** That is why one throw serves a row and a tray. The middle of a die stays
  within `REACH` of that place, and everything lies still after `THROW_MS`.
- **A throw comes from one side, and a die hits the table within a quarter of its size from its place.** So dice do not land on each
  other or on the rim of the tray.
- **Each colour has one colour of pips, in every theme.** So white dice in Cobalt and Ocean have nearly black pips, not the dark
  blue of the mock-ups. Pips have a contrast of at least 3 to 1 on every kind of dice and every floor. A browser test measures it on the screen.

## A roll

- `hits` says when a die lands, for sound and vibration. See [0011](0011-sound-and-feel.md).
- Give `useThrow` a `roll` that changes only when a roll happened, also a saved one, in the same render as the new dice.
- Always show five dice, also blank ones before the first roll. A die that appears during a throw lies still.
- The session refuses actions during a throw. The dice do not check that again.
- While a die moves, its name says "rolling", so a screen reader does not tell the number early. A screen that reads out the whole
  roll waits for `throwing` to end.

## A parent

- It sets `--die-size`, and `--die-shadow` and `--die-mark` from the theme. It gives the angle to `DieView` and never turns a die itself.
- All shadows lie below all dice. For that the five dice share one stacking context: `isolation: isolate` on what holds all of them,
  and nothing around a single die that makes its own, such as `transform`, `opacity`, `filter`, `will-change` or a `z-index`.
- Dice in flight reach outside the place where they lie. `overflow-x: clip` on the area of the dice keeps the page from getting
  wider, and a phone from zooming out. It makes no stacking context.
- A die stays the same element when it moves, for example to the rail. Otherwise it loses the keyboard focus.
- Where the place already shows that a die is held, `--die-bar: transparent` hides the bar under it.

## Known limits

- Dice can pass through each other in flight. They do not touch where they lie, if the parent gives them room.
- `DieView` needs a colour and a material that exist. Whoever saves a choice checks it when reading, and takes the theme's dice when
  it is unknown.
