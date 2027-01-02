import { expect, test } from 'vitest';
import type { Games } from './games.ts';
import {
  ann,
  app,
  asideIn,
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

/** What a later version of the app saved. This one cannot read it. */
const newer = { version: 2, more: 'new' };

/** A game of Ann that is on, as it is saved, with one roll done. */
async function going(seat = ann) {
  const { games, clock, store } = app();
  (await started(games, setup([seat, bot]))).act(ROLL);
  await clock.pass(900);
  return savedIn(store);
}

/** A storage where these games were set aside, in this order. */
function storeWith(...aside: readonly unknown[]) {
  const store = memoryStore();
  aside.forEach((game, index) => void store.aside.set(index - aside.length, game));
  return store;
}

async function offered(games: Games) {
  const aside = await games.setAside();
  if (!aside) throw new Error('Nothing is offered');
  return aside;
}

test('a game that was set aside is offered by the version that can read it', async () => {
  const { games, store } = app();
  const game = await going();
  store.game = { game: { ...game, version: 2 }, savedBy: 'newer' };
  expect(await games.open()).toEqual({ status: 'newer' });
  await started(games, setup([ben]));
  expect(await games.setAside()).toBeNull();
  expect(asideIn(store)).toEqual([{ ...game, version: 2 }]);

  // What a version that knows version 2 makes of it.
  for (const key of store.aside.keys()) store.aside.set(key, game);
  expect((await offered(app({ store }).games)).game).toEqual(game);
});

test('offering a game changes nothing', async () => {
  const store = storeWith(await going());
  const { games } = app({ store });
  const on = await started(games, setup([ben]));
  await offered(games);
  expect((await opened(games)).view.id).toBe(on.view.id);
  expect(store.aside.size).toBe(1);
});

test.each<[string, unknown]>([
  ['newer', newer],
  ['broken', 'nonsense'],
])('a %s game that was set aside stays where it is, and does not hide another', async (_, data) => {
  const game = await going();
  const store = storeWith(data, game);
  const { games } = app({ store });
  const { key } = await offered(games);
  expect(await games.goOnWith(key)).toEqual({ ok: true });
  expect(savedIn(store)).toEqual(game);
  expect(asideIn(store)).toEqual([data]);
  expect(await games.setAside()).toBeNull();
  const [stays] = store.aside.keys();
  expect(await games.goOnWith(Number(stays))).toEqual({ ok: false, reason: 'changed' });
  expect(savedIn(store)).toEqual(game);
  expect(asideIn(store)).toEqual([data]);
});

test('a finished game that was set aside is not offered, and stays', async () => {
  const first = app();
  await playOn(await started(first.games, setup([ann])), first.clock);
  const end = savedIn(first.store);
  const store = storeWith(end);
  const { games } = app({ store });
  expect(await games.setAside()).toBeNull();
  expect(await games.goOnWith(-1)).toEqual({ ok: false, reason: 'changed' });
  expect(store.game).toBeNull();
  expect(asideIn(store)).toEqual([end]);
});

test('without a game that is on, the one that was set aside goes on where it was', async () => {
  const game = await going();
  const { games, clock, store } = app({ store: storeWith(game) });
  expect(await games.open()).toEqual({ status: 'none' });
  expect(await games.goOnWith((await offered(games)).key)).toEqual({ ok: true });
  const session = await opened(games);
  expect(session.view).toMatchObject({ id: game.id, seats: [ann, bot], state: game.state });
  await playOn(session, clock);
  expect([...store.ended.keys()]).toEqual([game.id]);
  expect(asideIn(store)).toEqual([]);
});

test('a game that is on changes places with the one that was set aside', async () => {
  const game = await going();
  const { games, clock, store } = app({ store: storeWith(game) });
  const on = await started(games, setup([ben]));
  on.act(ROLL);
  await clock.pass(900);
  const before = savedIn(store);
  expect(await games.goOnWith((await offered(games)).key)).toEqual({ ok: true });
  expect(savedIn(store)).toEqual(game);
  expect(asideIn(store)).toEqual([before]);
  expect((await opened(games)).view.id).toBe(game.id);

  expect(await games.goOnWith((await offered(games)).key)).toEqual({ ok: true });
  expect((await opened(games)).view.state).toEqual(before.state);
  expect(asideIn(store)).toEqual([game]);
});

test('a finished game makes way, and is kept once', async () => {
  const game = await going();
  const { games, clock, store } = app({ store: storeWith(game) });
  await playOn(await started(games, setup([ben])), clock);
  const ended = [...store.ended.values()];
  expect(await games.goOnWith((await offered(games)).key)).toEqual({ ok: true });
  expect(savedIn(store)).toEqual(game);
  expect(asideIn(store)).toEqual([]);
  expect([...store.ended.values()]).toEqual(ended);
});

test('of several games the one that waits longest is offered, so each comes up', async () => {
  const all = [await going(), await going(ben), await going(ann)];
  const { games, store } = app({ store: storeWith(...all) });
  const ids: string[] = [];
  for (let i = 0; i < 6; i++) {
    const { key, game } = await offered(games);
    expect(await games.goOnWith(key)).toEqual({ ok: true });
    ids.push(game.id);
    expect(savedIn(store).id).toBe(game.id);
  }
  const order = all.map(({ id }) => id);
  expect(ids).toEqual([...order, ...order]);
  expect(store.aside.size).toBe(2);
});

test('a game that cannot be read makes way only after someone was told', async () => {
  const game = await going();
  const { games, store } = app({ store: storeWith(game) });
  store.game = { game: newer, savedBy: 'another' };
  const { key } = await offered(games);
  expect(await games.goOnWith(key)).toEqual({ ok: false, reason: 'changed' });
  expect(store.game.game).toEqual(newer);
  expect(asideIn(store)).toEqual([game]);
  expect(await games.open()).toEqual({ status: 'newer' });
  expect(await games.goOnWith(key)).toEqual({ ok: true });
  expect(asideIn(store)).toEqual([newer]);
});

test('two tabs cannot both take the same game', async () => {
  const game = await going();
  const store = storeWith(game);
  const [one, two] = [app({ store }), app({ store })];
  const on = await started(one.games, setup([ben]));
  const seen = await opened(two.games);
  const { key } = await offered(two.games);
  expect(await one.games.goOnWith(key)).toEqual({ ok: true });
  expect(await two.games.goOnWith(key)).toEqual({ ok: false, reason: 'changed' });
  expect(savedIn(store).id).toBe(game.id);
  expect(asideIn(store)).toMatchObject([{ id: on.view.id }]);

  // The other tab still shows the game that made way, and cannot play on with it.
  watch(seen);
  seen.act(ROLL);
  await two.clock.pass(900);
  expect(seen.view.problem).toBe('elsewhere');
  expect(savedIn(store).id).toBe(game.id);
});

test('a roll that could not be saved is not lost by going on with another game', async () => {
  const game = await going();
  const { games, clock, store } = app({ store: storeWith(game) });
  const on = await started(games, setup([ben]));
  store.does = 'full';
  on.act(ROLL);
  await clock.pass(0);
  const { key } = await offered(games);
  expect(await games.goOnWith(key)).toEqual({ ok: false, reason: 'no-storage' });
  expect(asideIn(store)).toEqual([game]);
  store.does = 'works';
  expect(await games.goOnWith(key)).toEqual({ ok: true });
  expect(asideIn(store)).toMatchObject([{ id: on.view.id, step: 1 }]);
});

test('nobody can roll while the games change places, and after a failure they can', async () => {
  const { games, clock, store } = app({ store: storeWith(await going()) });
  const on = await started(games, setup([ben]));
  const { key } = await offered(games);
  store.does = 'hangs';
  const asked = games.goOnWith(key);
  await clock.pass(0);
  expect(on.act(ROLL)).toEqual({ ok: false, reason: 'not-now' });
  await clock.pass(5_000);
  expect(await asked).toEqual({ ok: false, reason: 'no-storage' });
  expect(on.act(ROLL)).toEqual({ ok: true });
});

test('a storage that does not answer offers nothing, within 10 seconds', async () => {
  const { games, clock, store } = app({ store: storeWith(await going()) });
  for (const how of ['fails', 'stuck'] as const) {
    store.does = how;
    const asked = games.setAside();
    await clock.pass(10_000);
    expect(await asked).toBeNull();
  }
});

test('games that changed places too late are there as they are, once each', async () => {
  const game = await going();
  const { games, clock, store } = app({ store: storeWith(game) });
  const on = await started(games, setup([ben]));
  const { key } = await offered(games);
  store.does = 'lies';
  expect(await games.goOnWith(key)).toEqual({ ok: false, reason: 'no-storage' });
  store.does = 'works';
  expect(await games.goOnWith(key)).toEqual({ ok: false, reason: 'changed' });
  expect((await opened(games)).view.id).toBe(game.id);
  expect(asideIn(store)).toMatchObject([{ id: on.view.id }]);
  await clock.pass(0);
});
