# 0005: The rules as one function on plain data

`play(state, action, rollDie)` in `src/game/` gives a new state, or a reason why the action is refused. It never changes the
state that it got. Everything else imports only `src/game/index.ts`.

- **The state is plain JSON with a version number.** So one shape serves saving, online rooms and bots. A new shape gets a new
  version, and `readGame` must then still read the older ones.
- **The state holds only what cannot be worked out.** Totals, the round and the winners are functions, so they can never disagree.
- **Players are seats.** Names, bots and times belong to the session, which also checks who sends an action.
- **`readGame` checks that a saved game can be played to its end.** It does not notice every card that the rules could never
  lead to. It repairs and deletes nothing. It says `broken` or `newer`, and the session decides.
- **There is one action to roll.** It uses regular rolls first and then saved ones. `nextRoll` tells beforehand which it will be.
- **Fair dice** are made in `src/game/` from random bytes that are passed in. The app and the server each pass in their own.
