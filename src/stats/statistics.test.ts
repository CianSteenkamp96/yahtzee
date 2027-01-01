import { describe, expect, test } from 'vitest';
import { frozen } from '../game/testing.ts';
import type { Filter, Game } from './index.ts';
import { LAST_GAMES, statisticsOf } from './index.ts';
import { madeUp } from './testing.ts';

const count = (games: readonly Game[], filter: Filter = 'all') =>
  statisticsOf(frozen(games), filter);

const won = [200, 100];
const lost = [100, 200];
/** One game after the other, each a minute later. */
const inOrder = (...games: Parameters<typeof madeUp>[0][]) =>
  games.map((game, index) => madeUp({ finishedAt: index + 1, ...game }));

describe('which games count', () => {
  test('without games there is nothing', () => {
    expect(count([])).toMatchObject({
      played: 0,
      against: null,
      times: null,
      scores: { without: null, with: null },
      last: [],
      savedRolls: null,
    });
  });

  test('a game with statistics for nobody does not count', () => {
    const games = [madeUp({ you: null, rolls: [['11111']] }), madeUp({ points: [150, 100] })];
    expect(count(games)).toMatchObject({
      played: 1,
      scores: { without: { games: 1, highest: 150, lowest: 150 } },
      yahtzees: 0,
    });
    expect(count(games.slice(0, 1)).played).toBe(0);
  });

  test('on a shared phone only your seat counts', () => {
    const game = madeUp({
      seats: ['person', 'person', 'easy'],
      you: 1,
      points: [300, 250, 90],
      rolls: [['12345'], ['21345']],
    });
    expect(count([game])).toMatchObject({
      scores: { without: { highest: 250 } },
      against: { mixed: { won: 0, lost: 1 } },
      yahtzees: 0,
      faces: [2, 2, 2, 2, 2, 0],
    });
  });

  test('the order in which the games come does not matter', () => {
    const games = [
      ...inOrder({ points: won }, { points: lost }, { points: [150, 200] }),
      // Ended at the same moment, on two devices.
      madeUp({ id: 'b', finishedAt: 9, points: [202, 1] }),
      madeUp({ id: 'a', finishedAt: 9, points: [1, 201] }),
    ];
    const statistics = count(games);
    expect(statistics.last.map(({ score }) => score)).toEqual([200, 100, 150, 1, 202]);
    expect(count(games.toReversed())).toEqual(statistics);
  });
});

describe('won and lost', () => {
  test('against people, bots and both', () => {
    const { against, played } = count([
      madeUp({ seats: ['person', 'person'], points: won }),
      madeUp({ seats: ['person', 'easy', 'hard'], points: [200, 1, 2] }),
      madeUp({ seats: ['person', 'easy'], points: won }),
      madeUp({ seats: ['person', 'easy'], points: lost }),
      madeUp({ seats: ['person', 'person', 'easy'], points: [100, 200, 1] }),
    ]);
    expect(played).toBe(5);
    expect(against).toMatchObject({
      people: { won: 1, lost: 0 },
      bots: { won: 2, lost: 1 },
      mixed: { won: 0, lost: 1 },
      mostPlayers: 3,
    });
  });

  test('a shared win is a win', () => {
    for (const you of [0, 1]) {
      const games = [madeUp({ seats: ['person', 'person'], you, points: [200, 200] })];
      expect(count(games).against).toMatchObject({ people: { won: 1, lost: 0 }, longestWon: 1 });
    }
  });

  test('the hardest bot beaten is in a game that you won, and did not win with you', () => {
    const hardest = (...games: Game[]) => count(games).against?.hardestBot;
    const beaten = madeUp({ seats: ['medium', 'person', 'easy'], you: 1, points: [5, 9, 1] });
    expect(hardest(beaten)).toBe('medium');
    expect(hardest(beaten, madeUp({ seats: ['person', 'hard'], points: lost }))).toBe('medium');
    expect(hardest(madeUp({ seats: ['person', 'hard'], points: [200, 200] }))).toBeNull();
    expect(hardest(madeUp({ seats: ['person', 'easy'], points: lost }))).toBeNull();
    // You had more points than this bot, but someone else won.
    const third = madeUp({ seats: ['person', 'hard', 'person'], points: [5, 1, 9] });
    expect(hardest(third)).toBeNull();
    expect(hardest(madeUp({ seats: ['person', 'person'], points: won }))).toBeNull();
  });

  test('a streak goes on over a game alone and over one for nobody', () => {
    const { against } = count(
      inOrder(
        { points: won },
        { points: won },
        { points: [90] },
        { you: null, points: lost },
        { points: won },
        { points: lost },
      ),
    );
    expect(against).toMatchObject({
      streak: { isWon: false, games: 1 },
      longestWon: 3,
      longestLost: 1,
    });
  });

  test('the longest streak stays after shorter ones', () => {
    const { against } = count(
      inOrder({ points: won }, { points: won }, { points: lost }, { points: won }),
    );
    expect(against).toMatchObject({ streak: { isWon: true, games: 1 }, longestWon: 2 });
  });

  test('the longest losing streak, and a winning one that goes on now', () => {
    const { against } = count(
      inOrder({ points: lost }, { points: lost }, { points: won }, { points: won }),
    );
    expect(against).toMatchObject({
      streak: { isWon: true, games: 2 },
      longestWon: 2,
      longestLost: 2,
    });
  });
});

describe('time', () => {
  test('the longest, the shortest and all together', () => {
    const games = [madeUp({ minutes: 12 }), madeUp({ minutes: 5 }), madeUp({ minutes: 30 })];
    expect(count(games).times).toEqual({
      longest: 30 * 60_000,
      shortest: 5 * 60_000,
      total: 47 * 60_000,
    });
  });

  test('games alone count only as played and for scores, dice and saved rolls', () => {
    const alone = madeUp({ points: [90], minutes: 99, rolls: [['12345']], withSavedRolls: true });
    expect(count([alone])).toMatchObject({
      played: 1,
      alone: 1,
      against: null,
      times: null,
      scores: { with: { games: 1, highest: 90 } },
      last: [{ score: 90, result: 'alone' }],
      faces: [1, 1, 1, 1, 1, 0],
      savedRolls: { most: 2 },
    });
    const { times, against } = count([alone, madeUp({ minutes: 10 })]);
    expect(times).toEqual({ longest: 600_000, shortest: 600_000, total: 600_000 });
    expect(against?.mostPlayers).toBe(2);
  });
});

describe('scores', () => {
  test('the highest, the average and the lowest', () => {
    const games = [[100], [250], [201]].map((points) => madeUp({ points }));
    const { scores } = count(games);
    expect(scores.without).toMatchObject({ games: 3, highest: 250, lowest: 100 });
    expect(scores.without?.average).toBeCloseTo(551 / 3);
  });

  test('the upper bonus is for 63 or more in the upper half', () => {
    const upper = (ones: number) =>
      madeUp({ seats: ['person'], card: { sixes: 30, fives: 25, fours: 4, ones } });
    const { scores } = count([upper(3), upper(4)]);
    // 62 and 63, with 5 in Chance.
    expect(scores.without).toMatchObject({ upperBonuses: 1, lowest: 67, highest: 103 });
  });

  test('the last games are the newest ones, from old to new', () => {
    const games = Array.from({ length: LAST_GAMES + 1 }, (_, index) =>
      madeUp({ finishedAt: index + 1, points: [index] }),
    );
    const { last, played } = count(games);
    expect(played).toBe(21);
    expect(last.map(({ score }) => score)).toEqual(games.slice(1).map((_, index) => index + 1));
    expect(last.at(-1)).toMatchObject({ finishedAt: 21 * 60_000, withSavedRolls: false });
  });
});

describe('the filter for saved rolls', () => {
  /** Three wins with saved rolls, then a loss without. */
  const games = inOrder(
    { points: [400, 1], withSavedRolls: true, minutes: 20 },
    { points: [300, 1], withSavedRolls: true, minutes: 40 },
    { seats: ['person', 'hard', 'easy'], points: [350, 1, 2], withSavedRolls: true },
    { seats: ['person', 'person'], points: [250, 260], minutes: 3 },
  );

  test('high scores with and without are never mixed', () => {
    const apart = {
      with: { games: 3, highest: 400, average: 350, lowest: 300 },
      without: { games: 1, highest: 250, average: 250, lowest: 250 },
    };
    expect(count(games).scores).toMatchObject(apart);
    expect(count(games, 'with').scores).toMatchObject({ with: apart.with, without: null });
    expect(count(games, 'without').scores).toMatchObject({ with: null, without: apart.without });
  });

  test('everything counts as if there were no other games', () => {
    expect(count(games)).toMatchObject({
      played: 4,
      against: { streak: { isWon: false, games: 1 }, longestWon: 3, mostPlayers: 3 },
      times: { longest: 40 * 60_000, shortest: 3 * 60_000, total: 73 * 60_000 },
    });
    expect(count(games, 'with')).toMatchObject({
      played: 3,
      against: {
        bots: { won: 3, lost: 0 },
        people: { won: 0, lost: 0 },
        streak: { isWon: true, games: 3 },
        longestLost: 0,
        hardestBot: 'hard',
      },
      times: { longest: 40 * 60_000, shortest: 10 * 60_000, total: 70 * 60_000 },
    });
    expect(count(games, 'without')).toMatchObject({
      played: 1,
      against: {
        people: { won: 0, lost: 1 },
        streak: { isWon: false, games: 1 },
        longestWon: 0,
        mostPlayers: 2,
        hardestBot: null,
      },
      times: { total: 3 * 60_000 },
      savedRolls: null,
    });
  });

  test('it is known if there are both kinds, whatever is chosen and however long ago', () => {
    const old = madeUp({ withSavedRolls: true, finishedAt: 0 });
    const many = [old, ...inOrder(...Array.from({ length: LAST_GAMES }, () => ({})))];
    for (const filter of ['all', 'with', 'without'] as const) {
      expect(count(many, filter).hasBothKinds).toBe(true);
      expect(count(many.slice(1), filter).hasBothKinds).toBe(false);
    }
    expect(count(many).last.some(({ withSavedRolls }) => withSavedRolls)).toBe(false);
    const nobody = madeUp({ you: null });
    expect(count([old, nobody]).hasBothKinds).toBe(false);
  });
});

describe('dice', () => {
  test('a held die does not come up again', () => {
    const { faces } = count([madeUp({ rolls: [['41466', '-2---', '-4---']] })]);
    expect(faces).toEqual([1, 1, 0, 3, 0, 2]);
  });

  test('a turn that ends with five the same is a Yahtzee, in any row', () => {
    const games = [
      madeUp({ rolls: [['44444'], ['41444', '-4---'], ['11111', '----2', '----1']] }),
      // One that was there, but not when the score was chosen.
      madeUp({ rolls: [['33333', '-2---'], ['12345'], ['22222']] }),
    ];
    expect(count(games)).toMatchObject({ yahtzees: 4, mostYahtzees: 3 });
  });

  test('the average of each row, and how often it was 0', () => {
    const { rows } = count([
      madeUp({ card: { sixes: 18, yahtzee: 50 }, extraYahtzees: 2 }),
      madeUp({ card: { sixes: 12 } }),
      madeUp({ card: { sixes: 0 } }),
    ]);
    expect(rows.sixes).toEqual({ average: 10, zeros: 1 });
    expect(rows.yahtzee.average).toBeCloseTo(50 / 3);
    expect(rows.yahtzee.zeros).toBe(2);
    expect(rows.chance).toEqual({ average: 5, zeros: 0 });
  });
});

describe('saved rolls', () => {
  const turn = (rolls: number) => ['12345', ...Array(rolls - 1).fill('1----')];

  test('the most saved at once, and how many were used', () => {
    const rolls = [1, 3, 5, 1].map(turn);
    expect(count([madeUp({ withSavedRolls: true, rolls })]).savedRolls).toEqual({
      most: 2,
      used: 2,
      games: 1,
    });
  });

  test('every game starts with none, and the used ones add up', () => {
    const games = [
      madeUp({ withSavedRolls: true, rolls: [1, 1, 4].map(turn) }),
      madeUp({ withSavedRolls: true, rolls: [2, 1, 5].map(turn) }),
    ];
    expect(count(games).savedRolls).toEqual({ most: 4, used: 3, games: 2 });
  });

  test('without the option, rolls that are left are not saved', () => {
    const games = [madeUp({ rolls: [turn(1)] }), madeUp({ withSavedRolls: true, rolls: [] })];
    expect(count(games).savedRolls).toEqual({ most: 0, used: 0, games: 1 });
    expect(count(games.slice(0, 1)).savedRolls).toBeNull();
  });
});
