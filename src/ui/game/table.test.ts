import { describe, expect, test } from 'vitest';
import type { Dice, Row } from '../../game/index.ts';
import { nextRoll, play, ROWS, startGame } from '../../game/index.ts';
import type { View } from '../../session/index.ts';
import type { Moment, Table } from './table.ts';
import { tableOf, whyBlocked } from './table.ts';
import { dot, people, pip, player, viewOf } from './testing.ts';

const QUIET: Moment = { selected: null, settled: true, lastScore: null, note: null };
const table = (view: Parameters<typeof viewOf>[0], moment: Partial<Moment> = {}) =>
  tableOf(viewOf(view), { ...QUIET, ...moment });
const row = ({ rows }: Table, name: Row) => rows.find((each) => each.row === name);

const DICE: Dice = [5, 5, 2, 5, 3];
const FIVES: Dice = [5, 5, 5, 5, 5];
const ALL_HELD = [true, true, true, true, true] as const;

test('nobody can do anything while the dice still move, also when the session is ready', () => {
  const canDo = ({ canHold, button }: Table) => [canHold, button.does];
  expect(canDo(table({ dice: DICE }))).toEqual([true, 'roll']);
  expect(canDo(table({ dice: DICE }, { settled: false }))).toEqual([false, null]);
});

describe('rows', () => {
  test('show what each empty row is worth now, and the points in the others', () => {
    const now = table({ dice: DICE, players: [player({ ones: 3 })] });
    expect(row(now, 'ones')).toMatchObject({ points: 3, worth: null, label: 'Ones, scored 3' });
    expect(row(now, 'fives')).toMatchObject({ points: null, label: 'Fives, worth 15' });
    expect(row(now, 'fullHouse')?.worth?.points).toBe(0);
    expect(row(now, 'fives')?.canTap).toBe(true);
    expect(row(now, 'ones')?.canTap).toBe(false);
  });

  test('say nothing before the first roll', () => {
    expect(row(table({}), 'fives')).toMatchObject({ worth: null, label: 'Fives, empty' });
  });

  test.each([
    ['while the session rolls', { rolling: true }, {}],
    ['while the dice still move', {}, { settled: false }],
  ])('give nothing away %s', (_, view, moment) => {
    const now = table({ dice: FIVES, players: [player({ yahtzee: 50 })], ...view }, moment);
    expect(now.rows.every(({ worth, blocked, canTap }) => !worth && !blocked && !canTap)).toBe(
      true,
    );
    expect(now.line).toBeNull();
  });

  test('a bot shows what it can choose from, but nobody can tap it', () => {
    const now = table({ seats: [dot, ...people(1)], dice: DICE });
    expect(row(now, 'fives')).toMatchObject({ canTap: false, label: 'Fives, worth 15' });
  });
});

describe('a joker', () => {
  test('with 50 in the Yahtzee row it is an extra Yahtzee too', () => {
    const filled = { yahtzee: 50, fives: 15 };
    const now = table({ dice: FIVES, players: [player(filled)] }, { selected: 'smallStraight' });
    expect(now.line).toBe('Extra Yahtzee, and a joker');
    expect(now.button).toMatchObject({ label: 'Score 30 + 100', does: 'score' });
    expect(row(now, 'smallStraight')?.label).toBe('Small straight, worth 30 + 100, selected');
  });

  test('with 0 in the Yahtzee row there are no 100 points', () => {
    const filled = { yahtzee: 0, fives: 15 };
    const now = table({ dice: FIVES, players: [player(filled)] }, { selected: 'smallStraight' });
    expect(now.line).toBe('This Yahtzee is a joker');
    expect(now.button.label).toBe('Score 30');
  });

  test('the Yahtzee row tells how much the extra ones gave', () => {
    const now = table({ players: [player({ yahtzee: 50, ones: 1 }, 2)] });
    expect(row(now, 'yahtzee')?.label).toBe('Yahtzee, scored 50, plus 200');
    expect(row(now, 'ones')?.label).toBe('Ones, scored 1');
  });

  test('blocks the other rows, and says why', () => {
    const upperFirst = table({ dice: FIVES, players: [player({ yahtzee: 50 })] });
    expect(row(upperFirst, 'chance')).toMatchObject({ blocked: true, canTap: true });
    expect(row(upperFirst, 'chance')?.label).toBe('Chance, blocked by the joker rules');
    expect(whyBlocked(upperFirst.rows)).toBe('A joker goes in Fives first');
    const lowerFirst = table({ dice: FIVES, players: [player({ yahtzee: 50, fives: 5 })] });
    expect(row(lowerFirst, 'ones')?.blocked).toBe(true);
    expect(whyBlocked(lowerFirst.rows)).toBe('A joker goes in the lower half first');
  });

  test('goes in an upper row for 0 when nothing else is left', () => {
    const filled = Object.fromEntries(ROWS.map((name) => [name, 0]));
    const { ones: _, ...card } = { ...filled, yahtzee: 50 } as Record<Row, number>;
    const now = table({ dice: FIVES, players: [player(card)] }, { selected: 'ones' });
    expect(now.button).toMatchObject({ label: 'Score 0 + 100', does: 'score' });
  });

  test('a first Yahtzee is not one', () => {
    expect(table({ dice: FIVES }).line).toBe('Yahtzee!');
  });
});

describe('the button', () => {
  test.each<[string, Parameters<typeof viewOf>[0], Partial<Moment>, Table['button']]>([
    ['rolls', {}, {}, { label: 'Roll', does: 'roll', passive: false }],
    [
      'confirms the selected row',
      { dice: DICE },
      { selected: 'fives' },
      { label: 'Score 15', does: 'score', passive: false },
    ],
    [
      'asks for a row when no roll is left',
      { dice: DICE, rollsLeft: 0 },
      {},
      { label: 'Choose a row', does: null, passive: true },
    ],
    [
      'uses saved rolls after the regular ones',
      { dice: DICE, rollsLeft: 0, withSavedRolls: true, players: [player({}, 0, 1)] },
      {},
      { label: 'Use saved roll', does: 'useSavedRoll', passive: false },
    ],
    [
      'cannot roll with all dice held',
      { dice: DICE, held: ALL_HELD },
      {},
      { label: 'Choose a row', does: null, passive: true },
    ],
    [
      'waits while the dice roll',
      { rolling: true },
      {},
      { label: 'Roll', does: null, passive: false },
    ],
    [
      'makes a bot hurry',
      { seats: [dot, ...people(1)] },
      {},
      { label: 'Faster', does: 'hurry', passive: false },
    ],
    [
      'does nothing for a bot that hurries',
      { seats: [dot, ...people(1)], hurrying: true },
      {},
      { label: 'Hurrying', does: null, passive: true },
    ],
    [
      'does nothing in the pause after a score, so a double tap does not hurry the next bot',
      { seats: [...people(1), dot], seat: 1, scoredBy: 0 },
      {},
      { label: 'Faster', does: null, passive: false },
    ],
    [
      'has nothing to do after the last score of a game',
      { seats: [...people(1), dot], seat: null, scoredBy: 1 },
      {},
      { label: 'Game over', does: null, passive: true },
    ],
    [
      'tries to save again',
      { problem: 'no-storage', rolling: true },
      {},
      { label: 'Try again', does: 'tryAgain', passive: false },
    ],
    [
      'takes the game back from another tab',
      { problem: 'elsewhere' },
      {},
      { label: 'Go on here', does: 'goOnHere', passive: false },
    ],
  ])('%s', (_, view, moment, button) => {
    expect(table(view, moment).button).toEqual(button);
  });

  test('a row that is worth nothing any more is not selected', () => {
    const now = table({ dice: DICE, players: [player({ fives: 5 })] }, { selected: 'fives' });
    expect(now.button.label).toBe('Roll');
  });
});

describe('before the first roll', () => {
  const big = (view: Parameters<typeof viewOf>[0], moment?: Partial<Moment>) =>
    table(view, moment).sign;
  const started = [player({ ones: 1 }), player({ ones: 1 }), player({ ones: 1 })];

  test('several people pass the phone on, also right after opening the app', () => {
    const view = { seats: people(2), players: started, seat: 1 };
    expect(big(view)).toEqual({ above: 'Pass the phone to', big: 'Player 2', below: '' });
  });

  test('and with a bot between them too', () => {
    const view = { seats: [...people(2), dot], players: started };
    const lastScore = { seat: 2, row: 'sixes', points: 24, extra: 0 } as const;
    const below = 'Bot Dot scored 24 in Sixes';
    expect(big(view, { lastScore })).toEqual({
      above: 'Pass the phone to',
      big: 'Player 1',
      below,
    });
  });

  test('nobody has to pass it on in the first turn', () => {
    expect(big({ seats: people(3) })?.above).toBe('The first turn is for');
  });

  test('one person never passes it on', () => {
    expect(big({ seats: [...people(1), dot], players: started })?.big).toBe('Your turn');
    expect(big({ players: started })?.big).toBe('Round 2');
  });

  test('a bot shows that it is one', () => {
    expect(big({ seats: [dot, ...people(1)] })).toMatchObject({ above: 'Hard bot', big: 'Dot' });
  });
});

describe('after a score', () => {
  const full = player(Object.fromEntries(ROWS.map((name) => [name, 5])));
  const lastScore = { seat: 0, row: 'fives', points: 15, extra: 0 } as const;

  test('the card stays with who scored, and shows what it was', () => {
    const view = { seats: [...people(1), dot], players: [player({ fives: 15 }), player()] };
    const now = table({ ...view, seat: 1, scoredBy: 0 }, { lastScore });
    expect(now.player.name).toBe('You');
    expect(now.sign).toEqual({ above: 'You scored', big: '15', below: 'in Fives' });
    expect(now.round).toBe(1);
  });

  test('the round stays too, when that score was the last of it', () => {
    const view = { seats: people(2), players: [player({ fives: 15 }), player({ ones: 3 })] };
    expect(table({ ...view, scoredBy: 1 }, { lastScore: { ...lastScore, seat: 1 } }).round).toBe(1);
    expect(table(view).round).toBe(2);
  });

  test('also after the last score of the game', () => {
    const view = { seats: [...people(1), dot], players: [full, full], seat: null };
    const now = table(
      { ...view, scoredBy: 1 },
      { lastScore: { ...lastScore, seat: 1, extra: 100 } },
    );
    expect(now.player.name).toBe('Dot');
    expect(now.sign?.big).toBe('15 + 100');
    expect(now.round).toBe(13);
  });
});

test('six people have six different short names, and bots are called bots', () => {
  const six = table({ seats: people(6) }).players;
  expect(six.map(({ shortName }) => shortName)).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6']);
  expect(table({ seats: [...people(1), pip] }).players[1]?.fullName).toBe('Pip, easy bot');
});

test('saved rolls show only in a game with them', () => {
  expect(table({}).savedRolls).toBeNull();
  expect(table({ withSavedRolls: true, players: [player({}, 0, 4)] }).savedRolls).toBe(4);
});

test('a problem comes before everything else on the line', () => {
  const now = table({ dice: FIVES, problem: 'no-storage' }, { note: 'something' });
  expect(now.line).toBe('Cannot save yet. Keep the app open.');
});

test('with all five held it says how to roll again', () => {
  expect(table({ dice: DICE, held: ALL_HELD }).line).toBe('Let go of a die to roll again');
  expect(table({ dice: DICE, held: ALL_HELD, rollsLeft: 0 }).line).toBeNull();
});

describe('the text of a roll', () => {
  const rollOf = (view: Partial<View>) => tableOf({ ...viewOf(), ...view }, QUIET).roll;

  test('is another one for every roll of a whole game, and stays when dice are held', () => {
    let state = startGame({ players: 2, withSavedRolls: true });
    const seen: string[] = [rollOf({ state })];
    const act = (action: Parameters<typeof play>[1]) => {
      const result = play(state, action, () => 3);
      if (!result.ok) throw new Error(result.reason);
      state = result.state;
    };
    for (let turn = 0; state.turn; turn++) {
      // In some turns no roll is saved, and in the next ones all saved rolls are used.
      const rolls = turn % 6 < 4 ? 1 : 99;
      for (let roll = 0; roll < rolls && nextRoll(state); roll++) {
        act({ type: 'roll' });
        seen.push(rollOf({ state }));
        act({ type: 'hold', held: [true, false, true, false, false] });
        expect(rollOf({ state })).toBe(seen.at(-1));
      }
      const row = ROWS.find((name) => state.players[turn % 2]?.card.rows[name] === null) as Row;
      act({ type: 'score', row });
    }
    expect(seen.length).toBeGreaterThan(40);
    expect(new Set(seen).size).toBe(seen.length);
  });

  test('says nothing about the dice, and differs between games', () => {
    expect(rollOf(viewOf({ dice: FIVES }))).toBe(rollOf(viewOf({ dice: DICE })));
    expect(rollOf({ id: 'one' })).not.toBe(rollOf({ id: 'another' }));
  });
});
