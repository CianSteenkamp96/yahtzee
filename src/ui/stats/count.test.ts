import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { isYahtzee } from '../../game/index.ts';
import type { SavedGame } from '../../session/index.ts';
import {
  ann,
  app,
  ben,
  bot,
  memoryCopy,
  playOn,
  setup,
  started,
  watch,
} from '../../session/testing.ts';
import { statisticsOf } from '../../stats/index.ts';

// What the session keeps, and what `src/stats/` makes of it. Neither may import the other.

const old: SavedGame = JSON.parse(readFileSync('src/session/version-1-finished.json', 'utf8'));

async function finishedIn({ games }: ReturnType<typeof app>) {
  const result = await games.finished();
  if (!result.ok) throw new Error(result.reason);
  return result.games;
}

test('a game that was once saved gives these statistics, worked out by hand', async () => {
  const device = app();
  device.store.ended.set(old.id, old);
  const statistics = statisticsOf(await finishedIn(device), 'all');
  // 42 above without a bonus, 188 below, and one extra Yahtzee. The others have 145 and 253.
  const scores = { games: 1, highest: 330, average: 330, lowest: 330, upperBonuses: 0 };
  expect(statistics).toMatchObject({
    played: 1,
    alone: 0,
    hasBothKinds: false,
    against: {
      bots: { won: 0, lost: 0 },
      people: { won: 0, lost: 0 },
      mixed: { won: 1, lost: 0 },
      streak: { isWon: true, games: 1 },
      mostPlayers: 3,
      hardestBot: 'easy',
    },
    times: { longest: 168_800, shortest: 168_800, total: 168_800 },
    scores: { with: scores, without: null },
    yahtzees: 2,
    mostYahtzees: 2,
    faces: [22, 23, 11, 17, 13, 20],
    savedRolls: { most: 4, used: 4, games: 1 },
  });
  const zeros = Object.entries(statistics.rows).filter(([, { zeros }]) => zeros > 0);
  expect(zeros.map(([row]) => row)).toEqual(['ones', 'fourOfAKind']);
  expect(statistics.rows.threeOfAKind.average).toBe(20);
});

test('what is counted is what really happened in the games', async () => {
  const device = app();
  const expected = { faces: [0, 0, 0, 0, 0, 0], yahtzees: 0, most: 0, used: 0 };
  const you = 1;
  for (let game = 0; game < 8; game++) {
    const session = await started(device.games, { ...setup([ben, ann, bot], true), you });
    const { steps } = watch(session);
    await playOn(session, device.clock);
    for (const { seat, action, before, after } of steps) {
      if (seat !== you || !before.turn) continue;
      const saved = after.players[you]?.savedRolls ?? 0;
      if (action.type === 'roll') {
        after.turn?.dice?.forEach((die, place) => {
          if (!before.turn?.held[place])
            expected.faces[die - 1] = (expected.faces[die - 1] ?? 0) + 1;
        });
        expected.used += (before.players[you]?.savedRolls ?? 0) - saved;
      } else if (action.type === 'score') {
        if (before.turn.dice && isYahtzee(before.turn.dice)) expected.yahtzees++;
        expected.most = Math.max(expected.most, saved);
      }
    }
  }
  const { faces, yahtzees, savedRolls, played } = statisticsOf(await finishedIn(device), 'with');
  expect(played).toBe(8);
  expect({ faces, yahtzees, most: savedRolls?.most, used: savedRolls?.used }).toEqual(expected);
  // Otherwise this proves nothing.
  expect(Math.min(...Object.values({ ...expected, faces: 1 }))).toBeGreaterThan(0);
});

test('the statistics are the same after the storage was lost and the games came back', async () => {
  const copy = memoryCopy();
  // As it was written once, with its spaces and lines.
  copy.files.set(old.id, readFileSync('src/session/version-1-finished.json', 'utf8'));
  const device = app({ gameCopy: copy });
  for (const seats of [[ann], [ann, bot], [ben, ann]]) {
    await playOn(await started(device.games, setup(seats, true)), device.clock);
  }
  const before = await finishedIn(device);
  expect(before).toHaveLength(4);
  const after = await finishedIn(app({ gameCopy: copy }));
  expect(after).toHaveLength(4);
  expect(statisticsOf(after, 'all')).toEqual(statisticsOf(before, 'all'));
});
