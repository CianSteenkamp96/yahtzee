/**
 * A page for developers: the screens in states that are hard to reach. For example
 * `/dev/game.html?case=joker&theme=night&oneTap`. Without a case it lists them all. `page=settings`
 * shows that page instead of the game.
 */
import '@fontsource-variable/geist';
import { render } from 'preact';
import type { Dice } from '../src/game/index.ts';
import { ROWS } from '../src/game/index.ts';
import type { Games, Listener, Seat, Session, Step, View } from '../src/session/index.ts';
import { App } from '../src/ui/app.tsx';
import { dot, type Filled, people, pip, player, viewOf } from '../src/ui/game/testing.ts';
import '../src/ui/main.css';
import { DEFAULT_SETTINGS } from '../src/ui/settings.ts';
import { THEMES, type ThemeId } from '../src/ui/themes.ts';

const FIVES: Dice = [5, 5, 5, 5, 5];
const DICE: Dice = [5, 5, 2, 5, 3];
const HELD = [true, true, false, true, false] as const;
const HALF: Filled = { ones: 3, twos: 6, fours: 12, sixes: 18, threeOfAKind: 22, fullHouse: 25 };
const JOKER: Filled = { ...HALF, threes: 9, fives: 15, yahtzee: 50 };
const full = (more: Filled = {}): Filled => ({
  ...Object.fromEntries(ROWS.map((row) => [row, 10])),
  ...more,
});

const you = people(1);
const six = people(6);
const mixed: Seat[] = [...people(3), dot, pip, { kind: 'bot', name: 'Robin', level: 'medium' }];
const half = six.map((_, seat) => player({ ...HALF, chance: 10 + seat }, 0, 12));
const turn = { dice: DICE, held: HELD };
/** As wide as names can be, and two that start the same. */
const named: Seat[] = [
  { kind: 'person', name: 'WWWWWWWWWWWW' },
  { kind: 'person', name: 'Maximiliaan' },
  { kind: 'bot', name: 'Maximiliaa 2', level: 'medium' },
  { kind: 'person', name: 'Ömür' },
  { kind: 'bot', name: 'MMMMMMMMMMMM', level: 'hard' },
  { kind: 'person', name: 'Anna' },
];

const CASES: Record<string, View> = {
  first: viewOf({ seats: six }),
  turn: viewOf({ seats: [...you, dot, pip], players: half, ...turn }),
  alone: viewOf({ players: half, dice: DICE, withSavedRolls: true }),
  joker: viewOf({
    seats: mixed,
    players: [player(JOKER, 2, 12), ...half.slice(1)],
    dice: FIVES,
    held: [true, true, true, true, false],
    withSavedRolls: true,
  }),
  'joker-first': viewOf({ players: [player({ ...HALF, yahtzee: 50 })], dice: FIVES }),
  'joker-with-0': viewOf({ players: [player({ ...JOKER, yahtzee: 0 })], dice: FIVES }),
  saved: viewOf({ seats: six, players: half, ...turn, rollsLeft: 0, withSavedRolls: true }),
  /** The next roll is a Yahtzee. */
  'yahtzee-comes': viewOf({ seats: [...you, dot], players: half, ...turn }),
  'six-names': {
    ...viewOf({ seats: named, players: half, ...turn, withSavedRolls: true }),
    you: 3,
  },
  'six-names-pass': viewOf({ seats: named, players: half }),
  'six-names-bot': viewOf({ seats: named, players: half, seat: 4 }),
  'six-names-end': viewOf({
    seats: named,
    players: named.map((_, seat) => player(full({ chance: seat }))),
    seat: null,
  }),
  choose: viewOf({ players: half, ...turn, rollsLeft: 0 }),
  pass: viewOf({ seats: six, players: half, seat: 1, withSavedRolls: true }),
  'your-turn': viewOf({ seats: [...you, dot], players: half }),
  'bot-starts': viewOf({ seats: mixed, players: half, seat: 3 }),
  bot: viewOf({ seats: mixed, players: half, seat: 3, ...turn }),
  'no-storage': viewOf({ seats: six, players: half, problem: 'no-storage', rolling: true }),
  elsewhere: viewOf({ seats: six, players: half, ...turn, problem: 'elsewhere' }),
  'high-scores': viewOf({
    seats: mixed,
    players: six.map(() => player(full({ chance: 30 }), 11, 20)),
    dice: FIVES,
    withSavedRolls: true,
  }),
  end: viewOf({
    seats: six,
    players: six.map((_, seat) => player(full({ chance: 12 + seat, sixes: 30 }), seat)),
    seat: null,
  }),
  'end-alone': viewOf({ players: [player(full())], seat: null }),
  'end-shared': viewOf({
    seats: mixed,
    players: six.map((_, seat) => player(full({ chance: seat % 2 ? 20 : 12 }))),
    seat: null,
  }),
};

/** What was asked of the session, and which games were started. For tests. */
const asked: unknown[] = [];
Object.assign(window, { asked });

/** It stands still, and writes down what it is asked. Holding works, rolling a Yahtzee,
 * and a bot that hurries. */
function still(view: View): Session {
  let now = view;
  const listeners = new Set<Listener>();
  const tell = (view: View, step: Step | null) => {
    now = view;
    for (const listener of listeners) listener(now, step);
  };
  return {
    get view() {
      return now;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    act(action) {
      asked.push(action);
      const before = now.state;
      const { turn } = before;
      if (!turn || action.type === 'score') return { ok: true };
      const isRoll = action.type === 'roll';
      if (isRoll && view !== CASES['yahtzee-comes']) return { ok: true };
      const change = isRoll ? { dice: FIVES, rollsLeft: 1 } : { held: action.held };
      const after = { ...before, turn: { ...turn, ...change } };
      const step = { seat: turn.seat, action, before, after };
      tell({ ...now, state: after, rolling: isRoll, canAct: !isRoll }, step);
      if (isRoll) setTimeout(() => tell({ ...now, rolling: false, canAct: true }, null), 900);
      return { ok: true };
    },
    hurry() {
      asked.push('hurry');
      const before = now.state;
      if (!before.turn || before.turn.dice) return;
      const after = { ...before, turn: { ...before.turn, dice: DICE, rollsLeft: 2 } };
      const step = { seat: before.turn.seat, action: { type: 'roll' }, before, after } as const;
      tell({ ...now, state: after, rolling: true, hurrying: true }, step);
    },
    tryAgain: () => asked.push('tryAgain'),
    close: async () => void asked.push('close'),
  };
}

/** `?open=broken&start=no-storage` gives these answers, one after the other, and then it works. */
const wanted = new URLSearchParams(location.search);
const opens = wanted.getAll('open');
const starts = wanted.getAll('start');
const found = CASES[wanted.get('case') ?? ''];
const games: Games = {
  async open() {
    const status = opens.shift() as 'none' | undefined;
    return status ? { status } : { status: 'ready', session: still(found ?? viewOf()) };
  },
  async start(setup, replaces) {
    asked.push({ setup, replaces });
    const reason = starts.shift() as 'game-on' | undefined;
    if (reason) return { ok: false, reason };
    return { ok: true, session: still(viewOf({ seats: setup.seats })) };
  },
  finished: async () => ({ ok: true, games: [], unreadable: 0 }),
};

const List = () => (
  <ul>
    {Object.keys(CASES).map((name) => (
      <li key={name}>
        {Object.entries(THEMES)
          .filter(([, { look }]) => look === 'studio')
          .map(([theme]) => (
            <a key={theme} href={`?case=${name}&theme=${theme}`}>
              {name} {theme},{' '}
            </a>
          ))}
      </li>
    ))}
  </ul>
);

const theme = (wanted.get('theme') ?? 'ember') as ThemeId;
const settings = { ...DEFAULT_SETTINGS, theme, oneTap: wanted.has('oneTap') };
const page = wanted.get('page') ?? (opens.length > 0 ? 'start' : 'game');
if (page !== 'start' && history.state === null) {
  history.replaceState({ page: 'start', dialog: null, depth: 0 }, '');
  history.pushState({ page, dialog: null, depth: 1 }, '');
}
const store = { read: () => settings, keep: () => !wanted.has('full') };
render(
  found || wanted.size > 0 ? <App games={games} store={store} /> : <List />,
  document.getElementById('app') as HTMLElement,
);
