import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { SavedGame } from './saved-game.ts';
import {
  ann,
  app,
  beforeTheLastScore,
  ben,
  memoryCopy,
  memoryStore,
  opened,
  playOn,
  setup,
  started,
} from './testing.ts';

const old: SavedGame = JSON.parse(readFileSync('src/session/version-1-finished.json', 'utf8'));
const going: SavedGame = JSON.parse(readFileSync('src/session/version-1-going.json', 'utf8'));
const gameOf = (id: string): SavedGame => ({ ...old, id });
const textOf = (id: string) => JSON.stringify(gameOf(id));

/** The app with these games in its storage and these in its files. */
function device(stored: readonly string[], copied: readonly string[]) {
  const store = memoryStore();
  const copy = memoryCopy();
  for (const id of stored) store.ended.set(id, gameOf(id));
  for (const id of copied) copy.files.set(id, textOf(id));
  return { ...app({ store, gameCopy: copy }), copy };
}
const idsIn = (map: ReadonlyMap<string, unknown>) => [...map.keys()].sort();

const hasOneRowLeft = ({ card }: SavedGame['state']['players'][number]) =>
  Object.values(card.rows).filter((points) => points === null).length <= 1;

async function bringTogether({ games, clock }: Pick<ReturnType<typeof app>, 'games' | 'clock'>) {
  games.bringTogether();
  await clock.pass(0);
}

test('a game is in the second copy when it ends, and not before', async () => {
  const { games, clock, store, copy } = device([], []);
  await bringTogether({ games, clock });
  const session = await started(games, setup([ann, ben]));
  await playOn(session, clock, () => session.view.state.players.every(hasOneRowLeft));
  expect(copy.files.size).toBe(0);
  expect(copy.asked).toEqual(['names']);
  await playOn(session, clock);
  const { id } = session.view;
  expect(idsIn(copy.files)).toEqual([id]);
  expect(JSON.parse(copy.files.get(id) ?? '')).toEqual(store.ended.get(id));
});

test('a game that went on after a restart of the app is copied too', async () => {
  const { store, copy, games } = device([], []);
  const { id } = (await started(games, setup([ann]))).view;
  const restarted = app({ store, gameCopy: copy });
  const session = await opened(restarted.games);
  await bringTogether(restarted);
  await playOn(session, restarted.clock);
  expect(idsIn(copy.files)).toEqual([id]);
});

test('all games come back once when the storage is empty, and stay once', async () => {
  const { store, copy, games, clock } = device([], ['a', 'b', 'c']);
  await bringTogether({ games, clock });
  expect(store.ended).toEqual(new Map(['a', 'b', 'c'].map((id) => [id, gameOf(id)])));
  await bringTogether(app({ store, gameCopy: copy }));
  expect(await games.finished()).toMatchObject({ games: { length: 3 }, unreadable: 0 });
});

test('only what one of them misses goes to the other, also games from before the copy', async () => {
  const { store, copy, games, clock } = device(['older', 'both'], ['both', 'lost']);
  const inBoth = store.ended.get('both');
  await bringTogether({ games, clock });
  expect(idsIn(store.ended)).toEqual(['both', 'lost', 'older']);
  expect(idsIn(copy.files)).toEqual(['both', 'lost', 'older']);
  expect(store.ended.get('both')).toBe(inBoth);
  expect(copy.files.get('older')).toBe(textOf('older'));
});

test('many games come back in parts, also when a part gives less than was asked', async () => {
  const ids = Array.from({ length: 250 }, (_, index) => `game-${index}`);
  const { store, copy, games, clock } = device([], ids);
  copy.most = 70;
  await bringTogether({ games, clock });
  expect(store.ended.size).toBe(250);
  const other = device(ids, []);
  await bringTogether(other);
  expect(other.copy.files.size).toBe(250);
  expect(new Set(other.copy.asked)).toEqual(new Set(['names', 'add']));
});

test('a copy that gives nothing at all does not go round for ever', async () => {
  const { store, copy, games, clock } = device(['a'], ['b']);
  copy.most = 0;
  await bringTogether({ games, clock });
  expect(idsIn(store.ended)).toEqual(['a']);
  expect(idsIn(copy.files)).toEqual(['a', 'b']);
});

test.each<[string, string | null]>([
  ['cut off', textOf('bad').slice(0, 900)],
  ['empty', ''],
  ['not readable', null],
  ['nonsense', 'null'],
  ['of a game with another id', textOf('other')],
  ['of a game that is on', JSON.stringify({ ...going, id: 'bad' })],
  ['not a game', '{"id":"bad"}'],
])('a file that is %s stays as it is and harms nothing', async (_, text) => {
  const { store, copy, games, clock } = device(['here'], ['a', 'z']);
  copy.files.set('bad', text);
  await bringTogether({ games, clock });
  expect(idsIn(store.ended)).toEqual(['a', 'here', 'z']);
  expect(copy.files.get('bad')).toBe(text);
  expect(copy.files.has('here')).toBe(true);
});

test('a game of a newer version comes back as it was, and counts as one that cannot be read', async () => {
  const { store, copy, games, clock } = device([], ['a']);
  const newer = { version: 2, id: 'newer', somethingNew: [1, 2] };
  copy.files.set('newer', JSON.stringify(newer));
  await bringTogether({ games, clock });
  expect(store.ended.get('newer')).toEqual(newer);
  expect(await games.finished()).toMatchObject({ games: [{ id: 'a' }], unreadable: 1 });
});

test('every finished game with a good id is copied as it is, and comes back only if it can be read', async () => {
  const { store, copy, games, clock } = device(['a', '../a', 'a_b'], []);
  const odd = {
    going: { ...going, id: 'going' },
    broken: { id: 'broken', rows: 'gone' },
    newer: { version: 2, id: 'newer' },
  };
  for (const [id, data] of Object.entries(odd)) store.ended.set(id, data as unknown as SavedGame);
  for (const id of ['new_er', 'no-text']) {
    store.ended.set(id, { version: 2, id, rolls: 1n } as unknown as SavedGame);
  }
  await bringTogether({ games, clock });
  expect(idsIn(copy.files)).toEqual(['a', 'broken', 'going', 'newer']);
  for (const [id, data] of Object.entries(odd)) {
    expect(JSON.parse(copy.files.get(id) ?? '')).toEqual(data);
  }
  expect(store.ended.size).toBe(8);

  const files = new Map(copy.files);
  store.ended.clear();
  await bringTogether(app({ store, gameCopy: copy }));
  expect(idsIn(store.ended)).toEqual(['a', 'newer']);
  expect(copy.files).toEqual(files);
});

test.each([
  ['copy', 'b', 6, 5],
  ['store', 'y', 5, 6],
] as const)(
  'one game that the %s refuses does not stop the others',
  async (side, id, stored, copied) => {
    const { store, copy, games, clock } = device(['a', 'b', 'c'], ['x', 'y', 'z']);
    ({ store, copy })[side].refuses = id;
    await bringTogether({ games, clock });
    expect(store.ended.size).toBe(stored);
    expect(copy.files.size).toBe(copied);
    // It was not complete, so it is tried again.
    ({ store, copy })[side].refuses = null;
    await bringTogether({ games, clock });
    expect(idsIn(store.ended)).toEqual(idsIn(copy.files));
  },
);

test('a question that is refused does not stop the next one', async () => {
  const ids = Array.from({ length: 150 }, (_, index) => `game-${index}`);
  const { store, copy, games, clock } = device(['here'], ids);
  const { read } = copy;
  let isFirst = true;
  copy.read = (names) => {
    if (!isFirst) return read(names);
    isFirst = false;
    return Promise.reject(new Error('No memory'));
  };
  await bringTogether({ games, clock });
  expect(store.ended.size).toBe(51);
  expect(copy.files.has('here')).toBe(true);
});

test('games that cannot be read now do not stop the next ones from being copied', async () => {
  const ids = Array.from({ length: 200 }, (_, index) => `game-${index}`);
  const { store, copy, games, clock } = device(ids, []);
  const { finishedOf } = store;
  // Twice, and not one after the other.
  const fails = [1, 3];
  let call = 0;
  store.finishedOf = (asked, signal) =>
    fails.includes(++call)
      ? Promise.resolve({ ok: false, reason: 'failed' })
      : finishedOf(asked, signal);
  await bringTogether({ games, clock });
  expect(copy.files.size).toBeGreaterThan(100);
  expect(copy.files.size).toBeLessThan(200);
  await bringTogether({ games, clock });
  expect(copy.files.size).toBe(200);
});

test('after two failures in a row it stops copying until the next time', async () => {
  const ids = Array.from({ length: 200 }, (_, index) => `game-${index}`);
  const { copy, games, clock } = device(ids, []);
  let asked = 0;
  copy.add = () => {
    asked++;
    return Promise.reject(new Error('No memory'));
  };
  await bringTogether({ games, clock });
  expect(asked).toBe(2);
});

test('a slow phone copies all games in one go', async () => {
  const ids = Array.from({ length: 300 }, (_, index) => `game-${index}`);
  const { copy, games, clock } = device(ids, []);
  const { add } = copy;
  copy.add = async (some) => {
    await new Promise<void>((resolve) => void clock.after(110 * some.length, resolve));
    return add(some);
  };
  games.bringTogether();
  await clock.pass(60_000);
  expect(copy.files.size).toBe(300);
});

test('a game that the files never take is asked once each time, and not for ever', async () => {
  const { copy, games, clock } = device(['a'], []);
  copy.refuses = 'a';
  await bringTogether({ games, clock });
  await clock.pass(60_000);
  expect(copy.asked).toEqual(['names', 'add']);
  expect(await games.finished()).toMatchObject({ games: { length: 1 } });
  await clock.pass(60_000);
  expect(copy.asked).toEqual(['names', 'add', 'names', 'add']);
});

test('with a full storage nothing comes back, the copy still gets its games, and the next time works', async () => {
  const { store, copy, games, clock } = device(['a'], ['b', 'c']);
  store.does = 'full';
  expect(await games.finished()).toMatchObject({ games: [{ id: 'a' }] });
  await clock.pass(0);
  expect(idsIn(copy.files)).toEqual(['a', 'b', 'c']);
  store.does = 'works';
  expect(await games.finished()).toMatchObject({ games: { length: 3 } });
});

test('storage that cannot be read changes nothing', async () => {
  const { store, copy, games, clock } = device(['a'], ['b']);
  store.does = 'fails';
  await bringTogether({ games, clock });
  expect(copy.asked).toEqual(['names']);
  expect(idsIn(copy.files)).toEqual(['b']);
  store.does = 'works';
  await bringTogether({ games, clock });
  expect(idsIn(store.ended)).toEqual(['a', 'b']);
});

test('an Android side without a copy changes nothing', async () => {
  const { store, copy, games, clock } = device(['a'], []);
  copy.does = 'fails';
  expect(await games.finished()).toMatchObject({ ok: true, games: [{ id: 'a' }] });
  await playOn(await started(games, setup([ann])), clock);
  expect(store.ended.size).toBe(2);
  expect(copy.files.size).toBe(0);
});

test('a copy that never answers stops no game, and the statistics only for a while', async () => {
  const { store, copy, games, clock } = device(['a'], ['b']);
  copy.does = 'hangs';
  await bringTogether({ games, clock });
  const session = await started(games, setup([ann]));
  await playOn(session, clock);
  expect(store.ended.size).toBe(2);
  const asked = games.finished();
  await clock.pass(30_000);
  expect(await asked).toMatchObject({ ok: true, games: { length: 2 } });
  copy.does = 'works';
  await clock.pass(10_000);
  expect(await games.finished()).toMatchObject({ games: { length: 3 } });
});

test('statistics wait for the games that are coming back, but never longer than 30 seconds', async () => {
  const ids = Array.from({ length: 1000 }, (_, index) => `game-${index}`);
  const { store, copy, games, clock } = device([], ids);
  const { read } = copy;
  copy.read = async (names) => {
    await new Promise<void>((resolve) => void clock.after(1000, resolve));
    return read(names);
  };
  games.bringTogether();
  let isShown = false;
  const all = games.finished().finally(() => {
    isShown = true;
  });
  await clock.pass(9_000);
  expect(isShown).toBe(false);
  await clock.pass(1_000);
  expect(await all).toMatchObject({ games: { length: 1000 } });
  expect(copy.asked.filter((what) => what === 'names')).toHaveLength(1);

  store.ended.clear();
  copy.most = 10;
  const slow = app({ store, gameCopy: copy });
  copy.read = async (names) => {
    await new Promise<void>((resolve) => void slow.clock.after(9_000, resolve));
    return read(names);
  };
  const some = slow.games.finished();
  await slow.clock.pass(30_000);
  expect(await some).toMatchObject({ ok: true, games: { length: 30 } });
});

test('a game that ends while the two are compared is copied after it', async () => {
  const { copy, games, clock } = device([], []);
  const session = await started(games, setup([ann]));
  const last = await beforeTheLastScore(session, clock);
  copy.does = 'hangs';
  await bringTogether({ games, clock });
  // It has its list of names, and does not know this game yet.
  session.act(last);
  await clock.pass(0);
  copy.does = 'works';
  copy.release();
  await clock.pass(0);
  expect(idsIn(copy.files)).toEqual([session.view.id]);
  expect(copy.asked.filter((what) => what === 'names')).toHaveLength(2);
});

test('without a second copy, as in a browser, the storage gets no other question', async () => {
  const { store, games, clock } = app();
  await bringTogether({ games, clock });
  await playOn(await started(games, setup([ann])), clock);
  expect(await games.finished()).toMatchObject({ games: { length: 1 } });
  expect(store.askedForCopy).toBe(0);
});

test('when both are complete, nothing is asked again until a game ends', async () => {
  const { copy, games, clock } = device(['a'], ['a']);
  await bringTogether({ games, clock });
  await bringTogether({ games, clock });
  await games.finished();
  expect(copy.asked).toEqual(['names']);
});
