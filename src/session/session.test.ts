import { afterEach, expect, test, vi } from 'vitest';
import type { BotLevel } from '../bots/index.ts';
import { chooseAction } from '../bots/index.ts';
import type { Dice, GameState } from '../game/index.ts';
import { play, startGame } from '../game/index.ts';
import { fallsAs, seededDie } from '../game/testing.ts';
import type { Seat } from './saved-game.ts';
import type { Session } from './session.ts';
import {
  ann,
  app,
  beforeTheLastScore,
  ben,
  bot,
  opened,
  playOn,
  savedIn,
  setup,
  started,
  watch,
} from './testing.ts';

const ROLL = { type: 'roll' } as const;
const HOLD = { type: 'hold', held: [true, false, false, false, false] } as const;
const CHANCE = { type: 'score', row: 'chance' } as const;
const notNow = { ok: false, reason: 'not-now' };

const diceOf = (session: Session) => session.view.state.turn?.dice;

/** A game of Ann, with dice that count how often they were thrown. */
async function annPlays(seats: readonly Seat[] = [ann], withSavedRolls = false) {
  const rollDie = vi.fn(seededDie(7));
  const device = app({ rollDie });
  const session = await started(device.games, setup(seats, withSavedRolls));
  return { ...device, rollDie, session, seen: watch(session) };
}

afterEach(() => vi.unstubAllGlobals());

const level = (name: BotLevel): Seat => ({ kind: 'bot', name, level: name });

test.each<[string, Seat[], boolean]>([
  ['one person alone', [ann], false],
  ['one person alone with saved rolls', [ann], true],
  ['a bot that starts', [bot, ann], true],
  ['people and bots in any order', [ann, level('hard'), ben, level('medium')], false],
  ['six players', [bot, ann, level('medium'), bot, ben, level('hard')], true],
])('a whole game can be played: %s', async (_, seats, withSavedRolls) => {
  const { session, seen, clock, store } = await annPlays(seats, withSavedRolls);
  await playOn(session, clock);

  let state = startGame({ players: seats.length, withSavedRolls });
  for (const step of seen.steps) {
    expect(step.before).toEqual(state);
    expect(step.seat).toBe(state.turn?.seat);
    const dice = step.after.turn?.dice?.filter((_, place) => !state.turn?.held[place]) ?? [];
    const result = play(state, step.action, fallsAs(...(step.action.type === 'roll' ? dice : [])));
    state = (result as { state: GameState }).state;
    expect(step.after).toEqual(state);
  }
  expect(state.turn).toBeNull();
  expect(session.view.state).toEqual(state);

  const [ended] = store.ended.values();
  expect(ended?.state).toEqual(state);
  expect(ended?.seats).toEqual(seats);
  expect(ended?.turns).toHaveLength(13 * seats.length);
  const rolls = seen.steps.filter(({ action }) => action.type === 'roll').length;
  expect(ended?.turns.flatMap((turn) => turn.rolls)).toHaveLength(rolls);
});

test('a roll is saved before anyone can see it', async () => {
  const { session, seen, clock, store } = await annPlays();
  store.does = 'hangs';
  expect(session.act(ROLL)).toEqual({ ok: true });
  await clock.pass(3_000);
  const roll = seen.views.at(-1);
  expect(roll).toMatchObject({ rolling: true, canAct: false, problem: null });
  expect(roll?.state.turn).toMatchObject({ dice: null, rollsLeft: 3 });
  expect(seen.steps).toEqual([]);
});

test('at the moment that a roll or a score shows, it is in the storage', async () => {
  const { session, clock, store } = await annPlays([ann, bot], true);
  let checked = 0;
  session.subscribe((view, step) => {
    if (!step || step.action.type === 'hold') return;
    expect(savedIn(store).state).toEqual(view.state);
    expect(step.after).toBe(view.state);
    checked++;
  });
  await playOn(session, clock);
  expect(checked).toBeGreaterThan(50);
});

test('a double tap on Roll rolls once', async () => {
  const { session, seen, clock, rollDie } = await annPlays();
  expect(session.act(ROLL)).toEqual({ ok: true });
  expect(session.act(ROLL)).toEqual(notNow);
  await clock.pass(0);
  const dice = diceOf(session);
  for (const action of [ROLL, HOLD, CHANCE]) expect(session.act(action)).toEqual(notNow);
  await clock.pass(899);
  expect(session.view.rolling).toBe(true);
  expect(session.act(ROLL)).toEqual(notNow);
  await clock.pass(1);
  expect(session.view).toMatchObject({ rolling: false, canAct: true });
  expect(seen.views.at(-1)).toBe(session.view);
  expect(diceOf(session)).toEqual(dice);
  expect(rollDie).toHaveBeenCalledTimes(5);
  expect(seen.steps).toHaveLength(1);
});

test('a double tap on Score does not roll for the next person', async () => {
  const { session, clock, rollDie } = await annPlays([ann, ben]);
  session.act(ROLL);
  await clock.pass(1_000);
  expect(session.act(CHANCE)).toEqual({ ok: true });
  expect(session.act(ROLL)).toEqual(notNow);
  await clock.pass(699);
  expect(session.act(ROLL)).toEqual(notNow);
  expect(rollDie).toHaveBeenCalledTimes(5);
  await clock.pass(1);
  expect(session.view.state.turn?.seat).toBe(1);
  expect(session.act(ROLL)).toEqual({ ok: true });
});

test('quick taps on several dice all count, and the next roll waits until they are saved', async () => {
  const { session, seen, clock, store } = await annPlays();
  session.act(ROLL);
  await clock.pass(1_000);
  const dice = diceOf(session) as Dice;
  expect(session.act(HOLD)).toEqual({ ok: true });
  expect(session.act({ type: 'hold', held: [true, true, false, false, false] })).toEqual({
    ok: true,
  });
  expect(session.view.state.turn?.held).toEqual([true, true, false, false, false]);
  expect(session.act(ROLL)).toEqual({ ok: true });
  expect(session.act(HOLD)).toEqual(notNow);
  await clock.pass(1_000);
  expect(diceOf(session)?.slice(0, 2)).toEqual(dice.slice(0, 2));
  expect(seen.steps.map(({ action }) => action.type)).toEqual(['roll', 'hold', 'hold', 'roll']);
  expect(savedIn(store).state).toEqual(session.view.state);
  expect(store.busiest).toBe(1);
});

test('what the rules do not allow is refused with their reason', async () => {
  const { session, clock, seen } = await annPlays();
  expect(session.act(CHANCE)).toEqual({ ok: false, reason: 'roll-first' });
  session.act(ROLL);
  await clock.pass(1_000);
  session.act({ type: 'hold', held: [true, true, true, true, true] });
  expect(session.act(ROLL)).toEqual({ ok: false, reason: 'all-held' });
  expect(seen.steps).toHaveLength(2);
});

test('nobody can play for a bot', async () => {
  const { session, clock, rollDie } = await annPlays([bot, ann]);
  expect(session.view.canAct).toBe(false);
  expect(session.act(ROLL)).toEqual(notNow);
  await clock.pass(0);
  expect(rollDie).not.toHaveBeenCalled();
});

test('a bot waits, rolls, and waits again, so that people can follow it', async () => {
  const { seen, clock } = await annPlays([bot, ann]);
  const shown = () => seen.steps.map(({ action }) => action.type);
  await clock.pass(699);
  expect(shown()).toEqual([]);
  await clock.pass(1);
  expect(shown()).toEqual(['roll']);
  await clock.pass(900 + 699);
  expect(shown()).toEqual(['roll']);
  await clock.pass(1);
  expect(shown()).toEqual(['roll', 'hold']);
  await clock.pass(499);
  expect(shown()).toEqual(['roll', 'hold']);
  await clock.pass(1);
  expect(shown()).toEqual(['roll', 'hold', 'roll']);
});

test('a bot starts only when someone watches', async () => {
  const { games, clock } = app();
  const session = await started(games, setup([ann, bot]));
  session.act(ROLL);
  await clock.pass(1_000);
  session.act(CHANCE);
  await clock.pass(60_000);
  expect(session.view.state.turn).toMatchObject({ seat: 1, dice: null });
  const { steps } = watch(session);
  await clock.pass(600);
  expect(steps).toHaveLength(1);
});

test('hurrying shortens the wait that is going on, and all others until a person plays', async () => {
  const { session, seen, clock } = await annPlays([bot, bot, ann]);
  await clock.pass(200);
  session.hurry();
  expect(session.view.hurrying).toBe(true);
  await clock.pass(99);
  expect(seen.steps).toHaveLength(0);
  await clock.pass(1);
  expect(seen.steps).toHaveLength(1);
  // Without hurrying two turns take at least 2 x (900 + 700 + 600).
  await playOn(session, clock, () => session.view.state.turn?.seat === 2);
  expect(seen.steps.filter(({ action }) => action.type === 'score')).toHaveLength(2);
  expect(session.view.hurrying).toBe(false);
  await clock.pass(700);
  session.hurry();
  expect(session.view.hurrying).toBe(false);
  session.act(ROLL);
  session.hurry();
  await clock.pass(899);
  expect(session.view.rolling).toBe(true);
});

test('hurrying never makes a wait longer, also when the clock was set back', async () => {
  const { session, seen, clock } = await annPlays([bot, ann]);
  await clock.pass(200);
  clock.setBy(-3_600_000);
  session.hurry();
  await clock.pass(140);
  expect(seen.steps).toHaveLength(1);
});

test('a bot waits a moment after a score before it rolls', async () => {
  const { session, seen, clock } = await annPlays([ann, bot]);
  session.act(ROLL);
  await clock.pass(900);
  session.act(CHANCE);
  await clock.pass(700 + 599);
  expect(seen.steps).toHaveLength(2);
  await clock.pass(1);
  expect(seen.steps).toHaveLength(3);
});

test('a bot stops when nobody watches any more, and goes on when someone does', async () => {
  const { session, seen, clock } = await annPlays([bot, ann]);
  const other = watch(session);
  await clock.pass(700);
  seen.stop();
  await clock.pass(900 + 700);
  expect(other.steps).toHaveLength(2);
  expect(seen.steps).toHaveLength(1);
  other.stop();
  const { state } = session.view;
  await clock.pass(60_000);
  expect(session.view.state).toBe(state);
  const late = watch(session);
  await clock.pass(700);
  expect(late.steps).toHaveLength(1);
});

test('someone who starts to watch later does not make a pause or a wait longer', async () => {
  const { session, seen, clock } = await annPlays([bot, ann]);
  await clock.pass(500);
  watch(session);
  await clock.pass(200);
  expect(seen.steps).toHaveLength(1);
  await clock.pass(800);
  watch(session);
  await clock.pass(100);
  expect(session.view.rolling).toBe(false);
});

test('a pause takes as long when someone starts or stops watching in it', async () => {
  const { session, seen, clock } = await annPlays();
  session.act(ROLL);
  await clock.pass(300);
  seen.stop();
  await clock.pass(300);
  watch(session);
  await clock.pass(299);
  expect(session.view.rolling).toBe(true);
  await clock.pass(1);
  expect(session.view.rolling).toBe(false);
});

test('a hurried turn of a bot takes about a fifth of the time', async () => {
  const time = async (isHurried: boolean) => {
    const { session, clock } = await annPlays([bot, ann]);
    const start = clock.now();
    if (isHurried) session.hurry();
    for (; session.view.state.turn?.seat === 0; await clock.pass(10));
    return clock.now() - start;
  };
  const normal = await time(false);
  expect((await time(true)) / normal).toBeCloseTo(0.2, 1);
});

test('a roll that cannot be saved waits, and the same roll comes when saving works again', async () => {
  const { session, seen, clock, store, rollDie } = await annPlays();
  store.does = 'fails';
  session.act(ROLL);
  await clock.pass(5_000);
  expect(session.view).toMatchObject({ problem: 'no-storage', canAct: false });
  expect(session.view.state.turn?.dice).toBeNull();
  expect(session.act(ROLL)).toEqual(notNow);
  session.tryAgain();
  await clock.pass(0);
  expect(session.view.problem).toBe('no-storage');
  store.does = 'works';
  session.tryAgain();
  await clock.pass(0);
  expect(session.view.problem).toBeNull();
  expect(seen.steps).toHaveLength(1);
  expect(diceOf(session)?.join('')).toBe(savedIn(store).turns[0]?.rolls[0]);
  expect(rollDie).toHaveBeenCalledTimes(5);
  await clock.pass(900);
  expect(session.view.canAct).toBe(true);
});

test('saving is tried again without a tap, also in the turn of a bot', async () => {
  const { session, seen, clock, store } = await annPlays([bot, ann]);
  await clock.pass(700 + 900 + 600);
  store.does = 'fails';
  await clock.pass(30_000);
  expect(seen.steps.map(({ action }) => action.type)).toEqual(['roll', 'hold']);
  expect(session.view.problem).toBe('no-storage');
  store.does = 'works';
  await clock.pass(10_000);
  expect(session.view.problem).toBeNull();
  await playOn(session, clock, () => session.view.state.turn?.seat === 1);
  expect(session.view.state.turn?.seat).toBe(1);
});

test('storage that does not answer is a problem after 5 seconds', async () => {
  const { session, clock, store } = await annPlays();
  store.does = 'hangs';
  session.act(ROLL);
  await clock.pass(4_999);
  expect(session.view.problem).toBeNull();
  await clock.pass(1);
  expect(session.view.problem).toBe('no-storage');
  store.does = 'works';
  await clock.pass(10_000);
  expect(session.view).toMatchObject({ problem: null, rolling: true });
});

test('the game never saves twice at once, also when the storage does not stop', async () => {
  const { session, seen, clock, store } = await annPlays();
  store.does = 'stuck';
  session.act(ROLL);
  await clock.pass(5_000);
  expect(session.view.problem).toBe('no-storage');
  session.tryAgain();
  await clock.pass(60_000);
  expect(store.tries).toBe(2);
  store.does = 'works';
  store.release();
  await clock.pass(900);
  expect(session.view).toMatchObject({ problem: null, canAct: true });
  expect(seen.steps).toHaveLength(1);
  expect(store.busiest).toBe(1);
});

test('asking often to save again does not make the game try more often by itself', async () => {
  const { session, clock, store } = await annPlays();
  store.does = 'full';
  session.act(ROLL);
  for (let tap = 0; tap < 5; tap++) {
    await clock.pass(0);
    session.tryAgain();
  }
  await clock.pass(9_999);
  const { tries } = store;
  await clock.pass(10_000);
  expect(store.tries).toBe(tries + 1);
});

test('a save that is written only after that time counts', async () => {
  const { session, seen, clock, store } = await annPlays();
  store.does = 'late';
  session.act(ROLL);
  await clock.pass(2_000);
  session.tryAgain();
  store.does = 'works';
  await clock.pass(3_000);
  expect(session.view.problem).toBeNull();
  expect(seen.steps).toHaveLength(1);
  await clock.pass(900);
  session.act(ROLL);
  await clock.pass(900);
  expect(seen.steps).toHaveLength(2);
  expect(store.busiest).toBe(1);
});

test('a session knows its own record, also when the storage said that it was not written', async () => {
  const { session, seen, clock, store } = await annPlays();
  store.does = 'lies';
  session.act(ROLL);
  await clock.pass(0);
  expect(session.view.problem).toBe('no-storage');
  store.does = 'works';
  session.tryAgain();
  await clock.pass(900);
  expect(session.view).toMatchObject({ problem: null, canAct: true });
  expect(seen.steps).toHaveLength(1);
});

test('of two tabs with the same game only one roll counts', async () => {
  const one = await annPlays();
  const other = app({ store: one.store, rollDie: seededDie(99) });
  const session = await opened(other.games);
  const seen = watch(session);
  one.session.act(ROLL);
  await one.clock.pass(1_000);
  session.act(ROLL);
  await other.clock.pass(20_000);
  expect(session.view).toMatchObject({ problem: 'elsewhere', canAct: false, rolling: false });
  expect(seen.steps).toEqual([]);
  expect(session.view.state.turn?.dice).toBeNull();
  const again = await opened(other.games);
  expect(again.view.state).toEqual(one.session.view.state);
});

test('a tab stops when another one started a new game', async () => {
  const one = await annPlays([bot, ann]);
  const other = app({ store: one.store });
  const session = await started(other.games, setup([ben]), one.session.view.id);
  await one.clock.pass(10_000);
  expect(one.session.view).toMatchObject({ problem: 'elsewhere', rolling: false });
  expect(one.seen.steps).toEqual([]);
  expect(one.rollDie).toHaveBeenCalledTimes(5);
  expect(savedIn(one.store).id).toBe(session.view.id);
});

test('closing during a roll keeps that roll', async () => {
  const { store } = app();
  const rollDie = vi.fn(fallsAs(3, 1, 4, 1, 5));
  const { games, clock } = app({ store, rollDie });
  const session = await started(games, setup([ann]));
  const seen = watch(session);
  session.act(ROLL);
  const closing = session.close();
  expect(session.view).toMatchObject({ rolling: false, canAct: false });
  await closing;
  expect(session.act(ROLL)).toEqual(notNow);
  const again = await opened(games);
  expect(diceOf(again)).toEqual([3, 1, 4, 1, 5]);
  expect(again.view).toMatchObject({ rolling: false, canAct: true });
  await clock.pass(5_000);
  expect(session.view.rolling).toBe(false);
  expect(seen.steps).toEqual([]);
  expect(rollDie).toHaveBeenCalledTimes(5);
});

test('a hold that cannot be saved stops the game until it is saved', async () => {
  const { session, seen, clock, store } = await annPlays();
  session.act(ROLL);
  await clock.pass(1_000);
  store.does = 'full';
  expect(session.act(HOLD)).toEqual({ ok: true });
  await clock.pass(0);
  expect(session.view).toMatchObject({ problem: 'no-storage', canAct: false });
  expect(session.act(ROLL)).toEqual(notNow);
  store.does = 'works';
  session.tryAgain();
  await clock.pass(0);
  expect(session.view).toMatchObject({ problem: null, canAct: true, rolling: false });
  expect(seen.views.at(-1)).toBe(session.view);
  expect(savedIn(store).state.turn?.held).toEqual(HOLD.held);
  expect(seen.steps).toHaveLength(2);
  expect(session.act(ROLL)).toEqual({ ok: true });
});

test('a bot goes on by itself after its hold could not be saved', async () => {
  const { session, seen, clock, store, rollDie } = await annPlays([bot, ann]);
  await clock.pass(700 + 900 + 600);
  const thrown = rollDie.mock.calls.length;
  store.does = 'full';
  await clock.pass(5_000);
  expect(seen.steps.map(({ action }) => action.type)).toEqual(['roll', 'hold']);
  expect(session.view.problem).toBe('no-storage');
  expect(rollDie).toHaveBeenCalledTimes(thrown);
  store.does = 'works';
  session.tryAgain();
  await clock.pass(499);
  expect(session.view.problem).toBeNull();
  expect(seen.steps).toHaveLength(2);
  await clock.pass(1);
  expect(seen.steps.at(-1)?.action.type).toBe('roll');
});

test('the view says whose score is being shown, for as long as the pause after it', async () => {
  const { session, seen, clock } = await annPlays([ann, ben]);
  session.act(ROLL);
  await clock.pass(900);
  session.act(CHANCE);
  expect(session.view.scoredBy).toBeNull();
  await clock.pass(699);
  expect(session.view).toMatchObject({ scoredBy: 0, state: { turn: { seat: 1 } } });
  await clock.pass(1);
  expect(session.view.scoredBy).toBeNull();
  session.act(ROLL);
  await clock.pass(900);
  expect(seen.views.filter(({ scoredBy }) => scoredBy !== null)).toHaveLength(1);
  session.act(CHANCE);
  await clock.pass(0);
  expect(session.view.scoredBy).toBe(1);
});

test('the last score of the game is shown too, but not after opening it again', async () => {
  const { session, games, clock } = await annPlays();
  session.act(await beforeTheLastScore(session, clock));
  await clock.pass(0);
  expect(session.view).toMatchObject({ scoredBy: 0, state: { turn: null } });
  expect((await opened(games)).view.scoredBy).toBeNull();
  expect(session.view.scoredBy).toBeNull();
});

test('nobody can play on in a session that is closed', async () => {
  const { session, seen } = await annPlays();
  await session.close();
  expect(session.view.canAct).toBe(false);
  expect(session.act(ROLL)).toEqual(notNow);
  expect(seen.steps).toEqual([]);
});

test('closing during a pause of a bot stops it, and it goes on after opening', async () => {
  const { session, seen, games, clock } = await annPlays([bot, ann]);
  await clock.pass(700 + 900 + 300);
  await session.close();
  await clock.pass(60_000);
  expect(seen.steps).toHaveLength(1);
  const again = await opened(games);
  expect(again.view.state).toEqual(session.view.state);
  const { steps } = watch(again);
  await clock.pass(700);
  expect(steps.map(({ action }) => action)).toEqual([chooseAction('easy', session.view.state)]);
});

test('a listener may act in an event, and everyone still gets all events in order', async () => {
  const device = app();
  const session = await started(device.games, setup([ann]));
  session.subscribe((view, step) => {
    if (step?.action.type === 'hold' && !view.state.turn?.held[1]) {
      session.act({ type: 'hold', held: [true, true, false, false, false] });
    }
    if (view.canAct && view.state.turn?.held[1]) session.act(ROLL);
  });
  const { steps, views } = watch(session);
  session.act(ROLL);
  await device.clock.pass(1_000);
  session.act(HOLD);
  await device.clock.pass(1_000);
  expect(steps.slice(0, 4).map(({ action }) => action.type)).toEqual([
    'roll',
    'hold',
    'hold',
    'roll',
  ]);
  steps.slice(1).forEach((step, index) => {
    expect(step.before).toBe(steps[index]?.after);
  });
  expect(views.at(-1)).toBe(session.view);
});

test('a mistake in a listener does not stop the game or its saving', async () => {
  const reportError = vi.fn();
  vi.stubGlobal('reportError', reportError);
  const { games, clock, store } = app();
  const session = await started(games, setup([bot, ann]));
  session.subscribe(() => {
    throw new Error('A screen broke');
  });
  await playOn(session, clock);
  expect(reportError).toHaveBeenCalled();
  expect(store.ended.size).toBe(1);
});

test('nothing happens any more after the end', async () => {
  const { session, seen, clock } = await annPlays();
  session.act(await beforeTheLastScore(session, clock));
  await clock.pass(1_000);
  const steps = seen.steps.length;
  expect(session.view).toMatchObject({ canAct: false, state: { turn: null } });
  expect(session.act(ROLL)).toEqual(notNow);
  session.hurry();
  await clock.pass(60_000);
  expect(seen.steps).toHaveLength(steps);
});

test('someone who stops listening gets nothing more', async () => {
  const { session, seen, clock } = await annPlays();
  seen.stop();
  session.act(ROLL);
  await clock.pass(1_000);
  expect(seen.views).toEqual([]);
});

test('a person says how long the dice roll, and nobody can do anything until then', async () => {
  const { session, seen, clock, store } = await annPlays([ann, ben]);
  session.act(ROLL, { rollMs: 2_500 });
  expect(session.view).toMatchObject({ rolling: true, rollMs: 900 });
  await clock.pass(0);
  expect(session.view).toMatchObject({ rolling: true, rollMs: 2_500 });
  await clock.pass(2_499);
  expect(session.act(ROLL)).toEqual(notNow);
  expect(session.act(CHANCE)).toEqual(notNow);
  await clock.pass(1);
  expect(session.view).toMatchObject({ rolling: false, canAct: true });
  // It only says how this device shows a roll.
  expect(JSON.stringify([seen.steps, savedIn(store)])).not.toMatch(/rollMs|2500/);
});

test.each([
  [undefined, 900],
  [Number.NaN, 900],
  [Number.POSITIVE_INFINITY, 900],
  ['2500', 900],
  [0, 900],
  [-5, 900],
  [1_234, 1_234],
  [60_000, 2_500],
])('dice that should roll for %s ms roll for %i', async (rollMs, time) => {
  const { session, clock } = await annPlays();
  session.act(ROLL, { rollMs: rollMs as number });
  await clock.pass(0);
  expect(session.view.rollMs).toBe(time);
  await clock.pass(time - 1);
  expect(session.view.rolling).toBe(true);
  await clock.pass(1);
  expect(session.view.rolling).toBe(false);
});

test('after a long roll of a person a bot rolls as short as always, and waits for the dice', async () => {
  const { session, seen, clock } = await annPlays([ann, bot]);
  session.act(ROLL, { rollMs: 2_500 });
  await clock.pass(2_500);
  session.act(CHANCE);
  // The pause after a score, and then the time that a bot thinks after one.
  await clock.pass(700 + 600);
  expect(seen.steps.at(-1)).toMatchObject({ seat: 1, action: ROLL });
  expect(session.view).toMatchObject({ rolling: true, rollMs: 900 });
  await clock.pass(899);
  expect(session.view.rolling).toBe(true);
  await clock.pass(1);
  expect(session.view.rolling).toBe(false);
});

test('a long roll keeps its time when it is saved late, and when it is not the last thing that was asked', async () => {
  const { session, clock, store } = await annPlays();
  store.does = 'fails';
  session.act(ROLL, { rollMs: 1_600 });
  await clock.pass(5_000);
  session.act(ROLL, { rollMs: 2_500 });
  store.does = 'works';
  session.tryAgain();
  await clock.pass(1_599);
  expect(session.view).toMatchObject({ rolling: true, rollMs: 1_600 });
  await clock.pass(1);
  expect(session.view.rolling).toBe(false);
  // A hold or a score rolls nothing, so the last roll stays what it was.
  session.act(HOLD);
  session.act(CHANCE);
  await clock.pass(0);
  expect(session.view.rollMs).toBe(1_600);
});

test('a long roll lasts as long when someone starts or stops watching in it', async () => {
  const { session, seen, clock } = await annPlays([ann, bot]);
  session.act(ROLL, { rollMs: 2_500 });
  await clock.pass(1_000);
  seen.stop();
  await clock.pass(1_000);
  watch(session);
  await clock.pass(499);
  expect(session.view.rolling).toBe(true);
  await clock.pass(1);
  expect(session.view.rolling).toBe(false);
});
