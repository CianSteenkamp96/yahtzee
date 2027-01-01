import { expect, test } from 'vitest';
import { fallsAs, frozen } from '../game/testing.ts';
import { readSavedGame } from './saved-game.ts';
import { ann, app, ben, bot, playOn, savedIn, setup, started } from './testing.ts';
import ended from './version-1-finished.json' with { type: 'json' };
import going from './version-1-going.json' with { type: 'json' };

const change = (game: unknown, changes: object): unknown => ({ ...(game as object), ...changes });
const broken = { ok: false, reason: 'broken' };

test('every roll of a game is kept, with the dice that were held', async () => {
  const dice = fallsAs(2, 5, 5, 4, 4, 3, 1, 6, 1, 2, 3, 4, 6);
  const { games, clock, store } = app({ rollDie: dice });
  const session = await started(games, setup([ann, ben]));
  const doing = async (action: Parameters<typeof session.act>[0]) => {
    expect(session.act(action)).toEqual({ ok: true });
    await clock.pass(1000);
  };
  await doing({ type: 'roll' });
  await doing({ type: 'hold', held: [false, true, true, false, false] });
  await doing({ type: 'roll' });
  await doing({ type: 'score', row: 'fives' });
  expect(savedIn(store).turns).toEqual([{ rolls: ['25544', '3--16'], row: 'fives' }]);
  await doing({ type: 'roll' });
  expect(savedIn(store).turns).toEqual([
    { rolls: ['25544', '3--16'], row: 'fives' },
    { rolls: ['12346'], row: null },
  ]);
});

test('the time played leaves out long silences, a clock set back and the time that the app was closed', async () => {
  const { games, clock, store } = app();
  const played = () => savedIn(store).playedMs;
  let session = await started(games, setup([ann]));
  await clock.pass(10_000);
  session.act({ type: 'roll' });
  await clock.pass(3 * 3_600_000);
  expect(played()).toBe(10_000);
  session.act({ type: 'hold', held: [true, false, false, false, false] });
  await clock.pass(2_000);
  expect(played()).toBe(310_000);
  clock.setBy(-60_000);
  session.act({ type: 'hold', held: [true, true, false, false, false] });
  await clock.pass(0);
  expect(played()).toBe(310_000);
  await session.close();
  await clock.pass(240_000);
  const again = await games.open();
  if (again.status !== 'ready') throw new Error(again.status);
  session = again.session;
  await clock.pass(5_000);
  session.act({ type: 'hold', held: [true, true, true, false, false] });
  await clock.pass(0);
  expect(played()).toBe(315_000);
});

test('games that version 1 saved can still be read', () => {
  // Never change these two files. They stand for the games that people have.
  expect(readSavedGame(going)).toEqual({ ok: true, game: going });
  expect(readSavedGame(ended)).toEqual({ ok: true, game: ended });
  expect(going.turns.at(-1)?.row).toBeNull();
  expect(ended.state.turn).toBeNull();
});

test('a later change of a rule does not lose finished games', () => {
  const [player] = ended.state.players as [(typeof ended.state.players)[0]];
  const { rows } = player.card;
  // None of this is possible with the rules of today.
  const card = { rows: { ...rows, fullHouse: 28, yahtzee: 60, ones: 7 }, extraYahtzees: 40 };
  const players = [{ card, savedRolls: 999 }, ...ended.state.players.slice(1)];
  const old = change(ended, { state: { ...ended.state, players } });
  expect(readSavedGame(old)).toEqual({ ok: true, game: old });
});

test.each<[string, object]>([
  ['points that are no number', { card: { rows: { ones: 'x' } } }],
  ['a negative number of extra Yahtzees', { card: { extraYahtzees: -1 } }],
  ['no saved rolls', { savedRolls: undefined }],
])('a finished game with %s is broken', (_, wrong) => {
  const players = ended.state.players.map((player) => {
    const { card = {}, ...others } = wrong as { card?: { rows?: object } };
    const rows = { ...player.card.rows, ...card.rows };
    return { ...player, ...others, card: { ...player.card, ...card, rows } };
  });
  expect(readSavedGame(change(ended, { state: { ...ended.state, players } }))).toEqual(broken);
});

test.each<[string, object]>([
  ['players that are no list', { players: {} }],
  ['a player without a card', { players: [null, null, null] }],
  ['no option for saved rolls', { withSavedRolls: undefined }],
  ['a strange version of the rules', { version: 0 }],
])('a finished game with %s is broken', (_, wrong) => {
  expect(readSavedGame(change(ended, { state: { ...ended.state, ...wrong } }))).toEqual(broken);
});

test('a saved game can be read after every step', async () => {
  const { games, clock, store } = app();
  const session = await started(games, setup([bot, ann], true));
  let steps = 0;
  session.subscribe(() => {
    steps++;
    expect(readSavedGame(store.game?.game)).toMatchObject({ ok: true });
  });
  await playOn(session, clock);
  expect(steps).toBeGreaterThan(100);
  expect(readSavedGame(store.game?.game)).toMatchObject({ ok: true });
});

test('a game from a newer version is told apart from a broken one', () => {
  expect(readSavedGame({ version: 2 })).toEqual({ ok: false, reason: 'newer' });
  expect(readSavedGame(change(going, { state: { version: 2 } }))).toEqual({
    ok: false,
    reason: 'newer',
  });
});

const turn = going.turns.at(-1) as { rolls: string[]; row: null };
const earlier = going.turns.slice(0, -1);
const first = earlier[0] as { rolls: string[]; row: string };

test.each<[string, unknown]>([
  ['nothing', undefined],
  ['null', null],
  ['a text', 'game'],
  ['an empty object', {}],
  ['no version', change(going, { version: undefined })],
  ['a strange version', change(going, { version: '1' })],
  ['no state', change(going, { state: null })],
  ['no id', change(going, { id: '' })],
  ['a step that is not whole', change(going, { step: 1.5 })],
  ['a start that is no time', change(going, { startedAt: Number.NaN })],
  ['an end while the game is on', change(going, { finishedAt: 1 })],
  ['no end when the game is over', change(ended, { finishedAt: null })],
  ['a negative time', change(going, { playedMs: -1 })],
  ['a seat too few', change(going, { seats: going.seats.slice(0, -1) })],
  ['seats that are no list', change(going, { seats: { length: 3 } })],
  ['a hole in the seats', change(going, { seats: Array(going.seats.length) })],
  [
    'a bot without a level',
    change(going, { seats: going.seats.map(() => ({ ...bot, level: 'x' })) }),
  ],
  [
    '"you" on the seat of a bot',
    change(going, { you: going.seats.findIndex((s) => s.kind === 'bot') }),
  ],
  ['"you" on no seat', change(going, { you: 9 })],
  ['no "you" at all', change(going, { you: undefined })],
  ['no turns', change(going, { turns: null })],
  ['a hole in the turns', change(going, { turns: [...Array(earlier.length), turn] })],
  ['a turn too few', change(going, { turns: [...earlier.slice(1), turn] })],
  ['a round too many', change(going, { turns: [...going.turns.slice(0, 3), ...going.turns] })],
  ['the last turn missing', change(going, { turns: earlier })],
  ['a last turn with a row', change(going, { turns: [...earlier, { ...turn, row: 'chance' }] })],
  [
    'an earlier turn without a row',
    change(going, { turns: [{ ...first, row: null }, ...going.turns.slice(1)] }),
  ],
  [
    'a row that is not filled',
    change(going, { turns: [{ ...first, row: 'x' }, ...going.turns.slice(1)] }),
  ],
  [
    'a turn without rolls',
    change(going, { turns: [{ ...first, rolls: [] }, ...going.turns.slice(1)] }),
  ],
  [
    'a held die in a first roll',
    change(going, { turns: [{ ...first, rolls: ['1-345'] }, ...going.turns.slice(1)] }),
  ],
  [
    'a die with a 7',
    change(going, { turns: [{ ...first, rolls: ['17345'] }, ...going.turns.slice(1)] }),
  ],
  [
    'a roll without dice',
    change(going, { turns: [{ ...first, rolls: ['12345', '-----'] }, ...going.turns.slice(1)] }),
  ],
  [
    'other dice than on the table',
    change(going, { turns: [...earlier, { ...turn, rolls: ['11111'] }] }),
  ],
])('a saved game with %s is broken, and does not crash', (_, data) => {
  expect(readSavedGame(frozen(data))).toEqual(broken);
});
