/**
 * A page for developers: the screens in states that are hard to reach. For example
 * `/dev/game.html?case=joker&theme=night&oneTap`. Without a case it lists them all. `page=settings`
 * shows that page instead of the game. `page=statistics&finished=both` has made-up finished games.
 * `roll=long` makes the dice roll long.
 */
import '@fontsource-variable/geist';
import '@fontsource-variable/outfit';
import { render } from 'preact';
import type { Action, Dice } from '../src/game/index.ts';
import { play, ROWS } from '../src/game/index.ts';
import type {
  ActResult,
  Games,
  Listener,
  SavedGame,
  Seat,
  Session,
  Step,
  View,
} from '../src/session/index.ts';
import { App } from '../src/ui/app.tsx';
import { ROLL_LENGTHS } from '../src/ui/dice/index.ts';
import { dot, type Filled, people, pip, player, viewOf } from '../src/ui/game/testing.ts';
import '../src/ui/main.css';
import { DEFAULT_SETTINGS } from '../src/ui/settings.ts';
import { speakerOnThisDevice } from '../src/ui/sounds/index.ts';
import { savedGames } from '../src/ui/stats/testing.ts';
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
/** As long as names can be, and two that start the same. */
const named: Seat[] = [
  { kind: 'person', name: 'Bartholomeus' },
  { kind: 'person', name: 'Maximiliaan' },
  { kind: 'bot', name: 'Maximiliaa 2', level: 'medium' },
  { kind: 'person', name: 'Ömür' },
  { kind: 'bot', name: 'Wilhelmina W', level: 'hard' },
  { kind: 'person', name: 'Anna' },
];
/** Cut short, these would be the same. */
const alike = [...'ABCDEF'].map((last): Seat => ({ kind: 'person', name: `Wilhelmina ${last}` }));
const emoji = alike.map((seat): Seat => ({ ...seat, name: '\u{1f469}\u200d\u{1f467}'.repeat(12) }));
const widest = named.map((seat): Seat => ({ ...seat, name: 'W'.repeat(12) }));
const { chance: _, ...allButChance } = full();
const lastTurn = player(allButChance);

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
  'scored-0': viewOf({ players: [player({ ...HALF, twos: 0 })], dice: DICE }),
  saved: viewOf({ seats: six, players: half, ...turn, rollsLeft: 0, withSavedRolls: true }),
  /** The next roll is a Yahtzee. */
  'yahtzee-comes': viewOf({ seats: [...you, dot], players: half, ...turn }),
  'six-names': {
    ...viewOf({ seats: named, players: half, ...turn, withSavedRolls: true }),
    you: 3,
  },
  'six-names-pass': viewOf({ seats: named, players: half }),
  'six-alike': viewOf({ seats: alike, players: half, ...turn }),
  'six-emoji': viewOf({ seats: emoji, players: half, ...turn }),
  'three-alike': viewOf({ seats: alike.slice(0, 3), players: half.slice(0, 3), ...turn }),
  'two-alike': viewOf({ seats: alike.slice(0, 2), players: half.slice(0, 2), ...turn }),
  'widest-names': viewOf({ seats: widest, players: half }),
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
  'end-high': viewOf({
    seats: mixed,
    players: six.map((_, seat) => player(full({ yahtzee: 50, chance: 20 + seat }), 11)),
    seat: null,
  }),
  /** Any score in Chance ends the game. */
  'you-win': viewOf({
    seats: [...you, dot],
    players: [lastTurn, player(full({ sixes: 0 }))],
    ...turn,
  }),
  'bot-wins': viewOf({
    seats: [...you, dot],
    players: [lastTurn, player(full({ sixes: 30 }))],
    ...turn,
  }),
  'end-alone': viewOf({ players: [player(full())], seat: null }),
  'end-shared': viewOf({
    seats: mixed,
    players: six.map((_, seat) => player(full({ chance: seat % 2 ? 20 : 12 }))),
    seat: null,
  }),
};

const wanted = new URLSearchParams(location.search);

/** What was asked of the session, and which games were started. For tests. */
const asked: unknown[] = [];
Object.assign(window, { asked });

/** With `slow=open` or `slow=start` that waits until a test calls `answer()`. With `slow=throw` a throw takes long. */
const slow = wanted.get('slow');
const waitFor = (what: string) =>
  slow === what && new Promise<void>((answer) => Object.assign(window, { answer }));
/** Plays by the rules without waits or storage, and every die falls on 5. Bots only roll when they hurry. */
function simple(first: View): Session {
  let now = first;
  const listeners = new Set<Listener>();
  const tell = (change: Partial<View>, step: Step | null) => {
    now = { ...now, ...change };
    for (const listener of listeners) listener(now, step);
  };
  function act(action: Action, hurrying = false, rollMs = 900): ActResult {
    const before = now.state;
    const result = play(before, action, () => 5);
    if (!result.ok || !before.turn) return { ok: false, reason: 'not-now' };
    const { state } = result;
    const rolling = action.type === 'roll';
    const canAct = state.turn !== null && now.seats[state.turn.seat]?.kind === 'person';
    const step = { seat: before.turn.seat, action, before, after: state };
    tell({ state, rolling, rollMs, hurrying, canAct: canAct && !rolling }, step);
    const wait = hurrying ? 180 : slow === 'throw' ? 3000 : rollMs;
    if (rolling) setTimeout(() => tell({ rolling: false, canAct }, null), wait);
    return { ok: true };
  }
  return {
    get view() {
      return now;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    act(action, how) {
      asked.push(action);
      return act(action, false, how?.rollMs);
    },
    hurry() {
      asked.push('hurry');
      if (!now.state.turn?.dice) act({ type: 'roll' }, true);
    },
    tryAgain: () => asked.push('tryAgain'),
    close: async () => void asked.push('close'),
  };
}

/**
 * `?open=ready&open=broken&start=no-storage` gives these answers, one after the other, and then it
 * works. The same with `goOn`, for the game that `aside=turn` sets aside.
 */
const opens = wanted.getAll('open');
const starts = wanted.getAll('start');
const goOns = wanted.getAll('goOn');
const found = CASES[wanted.get('case') ?? ''];
const aside = CASES[wanted.get('aside') ?? ''];
const [savedGame] = savedGames({ count: 1 }) as [SavedGame];
const games: Games = {
  async open() {
    await waitFor('open');
    const status = opens.shift() as 'none' | 'ready' | undefined;
    return status && status !== 'ready'
      ? { status }
      : { status: 'ready', session: simple(found ?? viewOf()) };
  },
  async start(setup, replaces) {
    asked.push({ setup, replaces });
    await waitFor('start');
    const reason = starts.shift() as 'game-on' | undefined;
    if (reason) return { ok: false, reason };
    return { ok: true, session: simple(viewOf({ seats: setup.seats })) };
  },
  async setAside() {
    return aside ? { key: 1, game: { ...savedGame, ...aside, finishedAt: null } } : null;
  },
  async goOnWith(key) {
    asked.push({ goOnWith: key });
    const reason = goOns.shift() as 'no-storage' | undefined;
    return reason ? { ok: false, reason } : { ok: true };
  },
  async finished() {
    const name = wanted.get('finished') ?? 'none';
    if (name === 'no-storage' || name === 'newer') return { ok: false, reason: name };
    const unreadable = name === 'nobody' || name === 'unreadable' ? 2 : 0;
    return { ok: true, games: FINISHED[name] ?? [], unreadable };
  },
  settled: async () => true,
  bringTogether() {},
};

const FINISHED: Record<string, SavedGame[]> = {
  none: [],
  nobody: savedGames({ count: 2 }).map((game) => ({ ...game, you: null })),
  one: savedGames({ count: 1 }),
  alone: savedGames({ count: 60 }).filter(({ seats }) => seats.length === 1),
  without: savedGames({ kind: 'without' }),
  both: savedGames(),
  /** The last 20 are all of one kind. */
  before: [...savedGames().slice(1, 2), ...savedGames({ kind: 'without' }).slice(2)],
  high: savedGames({ extraYahtzees: 11 }),
};

const List = () => (
  <ul>
    {Object.keys(CASES).map((name) => (
      <li key={name}>
        {Object.keys(THEMES).map((theme) => (
          <a key={theme} href={`?case=${name}&theme=${theme}`}>
            {name} {theme},{' '}
          </a>
        ))}
      </li>
    ))}
  </ul>
);

/** Another `id` gives the dice other places in the tray. `name` is for everyone. */
if (found && wanted.has('id')) Object.assign(found, { id: wanted.get('id') });
if (found && wanted.has('name')) {
  Object.assign(found, {
    seats: found.seats.map((seat) => ({ ...seat, name: wanted.get('name') })),
  });
}
const theme = (wanted.get('theme') ?? 'ember') as ThemeId;
const settings = {
  ...DEFAULT_SETTINGS,
  theme,
  oneTap: wanted.has('oneTap'),
  shake: wanted.has('shake'),
  rollLength:
    ROLL_LENGTHS.find((name) => name === wanted.get('roll')) ?? DEFAULT_SETTINGS.rollLength,
};
const page = wanted.get('page') ?? (opens.length > 0 ? 'start' : 'game');
if (page !== 'start' && history.state === null) {
  history.replaceState({ page: 'start', dialog: null, depth: 0 }, '');
  history.pushState({ page, dialog: null, depth: 1 }, '');
}
const store = { read: () => settings, keep: () => !wanted.has('full') };
render(
  found || wanted.size > 0 ? (
    <App
      games={games}
      store={store}
      speaker={speakerOnThisDevice()}
      updates={null}
      onReady={() => {}}
    />
  ) : (
    <List />
  ),
  document.getElementById('app') as HTMLElement,
);
