import { expect, test } from 'vitest';
import { seededDie } from '../game/testing.ts';
import type { SavedGame, Seat, Setup } from './saved-game.ts';
import {
  ann,
  app,
  asideIn,
  beforeTheLastScore,
  ben,
  bot,
  memoryStore,
  opened,
  playOn,
  savedIn,
  setup,
  started,
  watch,
} from './testing.ts';

const ROLL = { type: 'roll' } as const;

test('without a saved game there is nothing to open', async () => {
  expect(await app().games.open()).toEqual({ status: 'none' });
});

test.each<[string, Setup]>([
  ['nobody', setup([])],
  ['only bots', { ...setup([bot, bot]), you: null }],
  ['seven players', setup(Array(7).fill(ann))],
  ['a name that is no text', setup([{ kind: 'person', name: 3 } as unknown as Seat])],
  [
    'saved rolls neither on nor off',
    { ...setup([ann]), withSavedRolls: null as unknown as boolean },
  ],
  ['a bot as "you"', { ...setup([ann, bot]), you: 1 }],
])('a game with %s does not start', async (_, wrong) => {
  const { games, store } = app();
  expect(await games.start(wrong, null)).toEqual({ ok: false, reason: 'invalid' });
  expect(store.game).toBeNull();
});

test('a new game starts with what was chosen, and nobody has to be "you"', async () => {
  const { games } = app();
  const chosen = { seats: [bot, ann], you: null, withSavedRolls: true };
  const { view } = await started(games, chosen);
  expect(view).toMatchObject({ seats: chosen.seats, you: null, state: { withSavedRolls: true } });
});

test('only what belongs to a seat is saved', async () => {
  const { games, store } = app();
  const photo = { photo: 'large' };
  const typed = { ...ann, ...photo };
  const { view } = await started(games, setup([typed, { ...bot, ...photo }]));
  typed.name = 'changed later';
  expect(savedIn(store).seats).toEqual([ann, bot]);
  expect(view.seats).toEqual([ann, bot]);
});

test.each(['closing', 'losing'])(
  'a game is the same after %s the app at every step',
  async (how) => {
    const seats = [ann, bot, ben];
    const whole = app({ rollDie: seededDie(5) });
    const session = await started(whole.games, setup(seats, true));
    await playOn(session, whole.clock);

    const store = memoryStore();
    const rollDie = seededDie(5);
    await started(app({ store, rollDie }).games, setup(seats, true));
    let restarts = 0;
    for (let over = false; !over; restarts++) {
      const { games, clock } = app({ store, rollDie });
      const part = await opened(games);
      const { steps } = watch(part);
      const before = part.view.state;
      await playOn(part, clock, () => steps.length > 0);
      if (how === 'closing') await part.close();
      expect(part.view.state).not.toEqual(before);
      expect(savedIn(store).state).toEqual(part.view.state);
      over = part.view.state.turn === null;
    }
    expect(restarts).toBeGreaterThan(100);
    const [ended] = store.ended.values();
    expect(ended?.state).toEqual(session.view.state);
    expect(ended?.turns).toEqual([...whole.store.ended.values()][0]?.turns);
  },
);

test('a finished game is kept once, and its end can still be opened', async () => {
  const { games, clock, store } = app();
  const session = await started(games, setup([ann]));
  session.act(await beforeTheLastScore(session, clock));
  expect(store.ended.size).toBe(0);
  await clock.pass(0);
  const all = await games.finished();
  expect(all).toMatchObject({ ok: true, unreadable: 0, games: [{ id: session.view.id }] });

  const restarted = app({ store });
  const end = await opened(restarted.games);
  watch(end);
  await restarted.clock.pass(60_000);
  expect(end.view.state).toEqual(session.view.state);
  await started(restarted.games, setup([ann]));
  expect(await restarted.games.finished()).toEqual(all);
});

test.each(['full', 'fails'] as const)(
  'older finished games stay when the storage %s at the last score, and the new one comes once',
  async (how) => {
    const { games, clock, store } = app();
    await playOn(await started(games, setup([ann])), clock);
    const older = [...store.ended.values()];
    expect(older).toHaveLength(1);
    const session = await started(games, setup([ann]));
    const last = await beforeTheLastScore(session, clock);
    store.does = how;
    session.act(last);
    await clock.pass(25_000);
    expect(session.view.problem).toBe('no-storage');
    expect([...store.ended.values()]).toEqual(older);
    store.does = 'works';
    session.tryAgain();
    await clock.pass(20_000);
    const all = await games.finished();
    expect(all).toMatchObject({ ok: true, games: [older[0], { id: session.view.id }] });
    expect(store.ended.size).toBe(2);
  },
);

test('the app closes before the last score is saved: the game is still on, and is kept once later', async () => {
  const { games, clock, store } = app();
  const session = await started(games, setup([ann]));
  const last = await beforeTheLastScore(session, clock);
  store.does = 'fails';
  session.act(last);
  await clock.pass(0);
  expect(session.view.state.turn).not.toBeNull();
  store.does = 'works';
  const restarted = app({ store });
  const again = await opened(restarted.games);
  expect(store.ended.size).toBe(0);
  again.act(last);
  await restarted.clock.pass(0);
  expect(again.view.state.turn).toBeNull();
  expect(store.ended.size).toBe(1);
});

test.each(['start', 'open'] as const)(
  'a last score that could not be saved is not lost by %s',
  async (how) => {
    const { games, clock, store } = app();
    const session = await started(games, setup([ann]));
    const { id } = session.view;
    const last = await beforeTheLastScore(session, clock);
    store.does = 'full';
    session.act(last);
    await clock.pass(0);
    await session.close();
    expect(await games.start(setup([ben]), id)).toEqual({ ok: false, reason: 'no-storage' });
    expect(await games.open()).toEqual({ status: 'no-storage' });
    store.does = 'works';
    if (how === 'start') await started(games, setup([ben]), id);
    else expect((await opened(games)).view.state.turn).toBeNull();
    expect([...store.ended.keys()]).toEqual([id]);
    expect(savedIn(store).id === id).toBe(how === 'open');
  },
);

test('a last score that could not be saved is saved later by itself, also after closing the game', async () => {
  const { games, clock, store } = app();
  const session = await started(games, setup([ann]));
  const last = await beforeTheLastScore(session, clock);
  store.does = 'fails';
  session.act(last);
  await session.close();
  store.does = 'works';
  await clock.pass(10_000);
  expect(store.ended.size).toBe(1);
});

test('a game that is on is not replaced without saying so', async () => {
  const { games, clock, store } = app();
  const first = await started(games, setup([ann]));
  expect(await games.start(setup([ben]), null)).toEqual({ ok: false, reason: 'game-on' });
  expect(await games.start(setup([ben]), 'another')).toEqual({ ok: false, reason: 'game-on' });
  expect(savedIn(store).id).toBe(first.view.id);
  expect(first.act(ROLL)).toEqual({ ok: true });
  await clock.pass(900);
  expect(first.view.canAct).toBe(true);
  const second = await started(games, setup([ben]), first.view.id);
  expect(savedIn(store).id).toBe(second.view.id);
  expect(first.view.canAct).toBe(false);
});

test('a game that is replaced in this tab does not say that it went on elsewhere', async () => {
  const { games, clock, store } = app();
  const old = await started(games, setup([ann]));
  const seen = watch(old);
  store.does = 'late';
  const starting = games.start(setup([ben]), old.view.id);
  await clock.pass(0);
  old.act(ROLL);
  await clock.pass(5_000);
  expect(await starting).toMatchObject({ ok: true });
  expect(old.view).toMatchObject({ problem: null, canAct: false, rolling: false });
  expect(seen.views.filter(({ problem }) => problem === 'elsewhere')).toEqual([]);
});

test('storage that never answers does not keep anyone waiting for ever', async () => {
  const { games, clock, store } = app();
  store.does = 'stuck';
  const results = Promise.all([games.start(setup([ann]), null), games.open(), games.finished()]);
  await clock.pass(20_000);
  expect(await results).toEqual([
    { ok: false, reason: 'no-storage' },
    { status: 'no-storage' },
    { ok: false, reason: 'no-storage' },
  ]);
});

test('opening does not wait for ever for a save that never ends', async () => {
  const { games, clock, store } = app();
  const session = await started(games, setup([ann]));
  store.does = 'stuck';
  session.act(ROLL);
  await clock.pass(0);
  store.does = 'works';
  const opening = games.open();
  await clock.pass(10_000);
  expect(await opening).toEqual({ status: 'no-storage' });
  expect(store.tries).toBe(2);
  store.release();
  await clock.pass(0);
  expect((await opened(games)).view.state.turn?.dice).toHaveLength(5);
  expect(store.busiest).toBe(1);
});

test('a double tap on Start starts one game', async () => {
  const { games, store } = app();
  const old = await started(games, setup([ann]));
  const [one, two] = await Promise.all([
    games.start(setup([ben]), old.view.id),
    games.start(setup([ben]), old.view.id),
  ]);
  expect(two).toEqual({ ok: false, reason: 'game-on' });
  if (!one.ok) throw new Error(one.reason);
  expect(savedIn(store).id).toBe(one.session.view.id);
  expect(one.session.act(ROLL)).toEqual({ ok: true });
});

test('opening again closes the session that there was', async () => {
  const { games, clock, store } = app();
  const first = await started(games, setup([bot, ann]));
  const seen = watch(first);
  const second = await opened(games);
  await clock.pass(5_000);
  expect(seen.steps).toEqual([]);
  expect(first.view.problem).toBeNull();
  watch(second);
  await clock.pass(5_000);
  expect(savedIn(store).step).toBeGreaterThan(0);
});

test('opening twice at once leaves one session to play on', async () => {
  const { games } = app();
  await started(games, setup([ann]));
  const [first, second] = await Promise.all([opened(games), opened(games)]);
  expect(first.view.canAct).toBe(false);
  expect(second.view.canAct).toBe(true);
});

test.each(['fails', 'hangs'] as const)(
  'no game starts or opens when the storage %s',
  async (how) => {
    const { games, clock, store } = app();
    store.does = how;
    const results = Promise.all([games.start(setup([ann]), null), games.open(), games.finished()]);
    await clock.pass(10_000);
    expect(await results).toEqual([
      { ok: false, reason: 'no-storage' },
      { status: 'no-storage' },
      { ok: false, reason: 'no-storage' },
    ]);
    expect(store.game).toBeNull();
    store.does = 'works';
    await started(games, setup([ann]));
  },
);

test('a start that is written late follows the same rules', async () => {
  const { games, clock, store } = app();
  store.does = 'late';
  const starting = games.start(setup([ann]), null);
  await clock.pass(1_000);
  store.does = 'works';
  const other = await started(app({ store }).games, setup([ben]));
  await clock.pass(5_000);
  expect(await starting).toEqual({ ok: false, reason: 'game-on' });
  expect(savedIn(store).id).toBe(other.view.id);
});

test.each<['broken' | 'newer', unknown]>([
  ['broken', { half: 'a game' }],
  ['broken', 'nonsense'],
  ['newer', { version: 2, players: [] }],
])('a %s game is kept as it is, also when a new one starts', async (status, data) => {
  const { games, store } = app();
  store.game = { game: data, savedBy: 'another' };
  expect(await games.open()).toEqual({ status });
  expect(store.game.game).toEqual(data);
  expect(asideIn(store)).toEqual([]);
  await started(games, setup([ann]));
  expect(asideIn(store)).toEqual([data]);
});

test('a game that cannot be read is not set aside before someone was told', async () => {
  const { games, store } = app();
  store.game = { game: 'nonsense', savedBy: 'another' };
  const startBen = () => games.start(setup([ben]), null);
  expect(await startBen()).toEqual({ ok: false, reason: 'game-on' });
  expect(await startBen()).toEqual({ ok: false, reason: 'game-on' });
  expect(store.game.game).toBe('nonsense');
  expect(await games.open()).toEqual({ status: 'broken' });
  expect(await startBen()).toMatchObject({ ok: true });
  expect(asideIn(store)).toEqual(['nonsense']);
});

test.each(['full', 'fails'] as const)(
  'when opening again fails because the storage %s, the old session can play on',
  async (how) => {
    const { games, clock, store } = app();
    const session = await started(games, setup([ann, bot]));
    const seen = watch(session);
    if (how === 'full') {
      store.does = how;
      session.act(ROLL);
      await clock.pass(0);
    }
    store.does = how;
    expect(await games.open()).toEqual({ status: 'no-storage' });
    expect(session.view.problem).toBe(how === 'full' ? 'no-storage' : null);
    expect(seen.views.at(-1)).toBe(session.view);
    store.does = 'works';
    session.tryAgain();
    await clock.pass(900);
    expect(session.view).toMatchObject({ problem: null, canAct: true });
    // The bot plays on too.
    await playOn(session, clock);
    expect(store.ended.size).toBe(1);
  },
);

test('a bot does nothing while its game is being opened again', async () => {
  const { games, clock, store } = app();
  const session = await started(games, setup([bot, ann]));
  const seen = watch(session);
  store.does = 'hangs';
  const opening = games.open();
  await clock.pass(4_999);
  session.hurry();
  expect(session.view).toMatchObject({ rolling: false, hurrying: false });
  expect(seen.steps).toEqual([]);
  await clock.pass(1);
  expect(await opening).toEqual({ status: 'no-storage' });
  await clock.pass(700);
  expect(session.view.rolling).toBe(true);
});

test('nobody can roll while the game is being opened again', async () => {
  const { games, clock, store } = app();
  const session = await started(games, setup([ann]));
  store.does = 'hangs';
  const opening = games.open();
  await clock.pass(0);
  expect(session.act(ROLL)).toEqual({ ok: false, reason: 'not-now' });
  await clock.pass(5_000);
  await opening;
  expect(session.act(ROLL)).toEqual({ ok: true });
});

test('a session that was closed stays closed when opening fails', async () => {
  const { games, store } = app();
  const session = await started(games, setup([ann]));
  await session.close();
  store.does = 'fails';
  await games.open();
  expect(session.view.canAct).toBe(false);
});

test('finished games that cannot be read are counted and kept', async () => {
  const { games, store } = app();
  store.ended.set('x', { version: 2 } as unknown as SavedGame);
  expect(await games.finished()).toEqual({ ok: true, games: [], unreadable: 1 });
  expect(store.ended.size).toBe(1);
});

test('a game without an end among the finished ones does not count, and is kept', async () => {
  const { games, clock, store } = app();
  await playOn(await started(games, setup([ann])), clock);
  await started(games, setup([ann, bot]));
  const going = savedIn(store);
  store.ended.set(going.id, going);
  expect(await games.finished()).toMatchObject({ games: [{ seats: [ann] }], unreadable: 1 });
  expect(store.ended.size).toBe(2);
});

test('everything is saved only when the last roll is, also after leaving the game', async () => {
  const { games, clock, store } = app();
  expect(await games.settled()).toBe(true);
  const session = await started(games, setup([ann]));
  store.does = 'fails';
  session.act(ROLL);
  await clock.pass(0);
  const asked = games.settled();
  await clock.pass(10_000);
  expect(await asked).toBe(false);
  store.does = 'works';
  const again = games.settled();
  await clock.pass(10_000);
  expect(await again).toBe(true);
  expect(savedIn(store).step).toBe(1);
});
