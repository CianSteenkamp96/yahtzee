# 0004: Two looks, and themes as data

The owner chose Studio and Lounge from five mock-ups, because Studio is the clearest and the tray in Lounge is nice to throw in.

The mock-ups of these two were removed when the app had both looks, because two homes for one look drift apart. [The looks](../design/README.md) describes them now. They are still in the
history of this repo: `git show 674779a:docs/design/studio.html`.

- A **look** is a layout of the game screen, with its own components. Both use the same session and the same parts for dice.
- A **theme** is a list of colours for one look, as CSS variables. Adding one needs no new component.
- **Dice** have a colour and a material that are separate from the theme. A theme names its own default pair.
- The menus, settings and statistics have one layout, in the colours of the theme.
