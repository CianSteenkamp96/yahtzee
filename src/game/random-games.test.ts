import { expect, test } from 'vitest';
import type { Action, Die, GameState, Row, Scorecard } from './index.ts';
import { choices, nextRoll, play, ROWS, readGame, startGame, totals, winners } from './index.ts';
import { frozen } from './testing.ts';

/**
 * Plays whole games at random and checks them with a second count of the rules. That count is
 * written in another way, and sees only a log: which dice each player scored, in which row.
 */

type Scored = { seat: number; dice: number[]; row: Row; rolls: number };

/** The same numbers every time, so that a failure can be repeated. */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const UPPER = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];
const add = (numbers: number[]) => numbers.reduce((sum, number) => sum + number, 0);

/** What a turn is worth, and if the joker rules allow it, given the earlier turns of that player. */
function count(turn: Scored, earlier: Scored[]) {
  const sorted = [...turn.dice].sort().join('');
  const different = [...new Set(sorted)].join('');
  const sum = add(turn.dice);
  const taken = earlier.map(({ row }) => row as string);
  const isYahtzee = different.length === 1;
  const joker = isYahtzee && taken.includes('yahtzee');
  const firstYahtzee = earlier.find(({ row }) => row === 'yahtzee');
  const extra = joker && new Set(firstYahtzee?.dice).size === 1;

  const own = UPPER[Number(different[0]) - 1] as string;
  const isUpper = UPPER.includes(turn.row);
  const lowerIsFull = ROWS.every((row) => UPPER.includes(row) || taken.includes(row));
  let allowed = !taken.includes(turn.row);
  if (joker && !taken.includes(own)) allowed &&= turn.row === own;
  else if (joker && !lowerIsFull) allowed &&= !isUpper;

  const number = String(UPPER.indexOf(turn.row) + 1);
  const points: Record<string, number> = {
    [turn.row]: Number(number) * (sorted.split(number).length - 1),
    threeOfAKind: /(.)\1\1/.test(sorted) ? sum : 0,
    fourOfAKind: /(.)\1\1\1/.test(sorted) ? sum : 0,
    fullHouse: joker || /^(?!(.)\1{4})(.)\2+(.)\3+$/.test(sorted) ? 25 : 0,
    smallStraight: joker || /1234|2345|3456/.test(different) ? 30 : 0,
    largeStraight: joker || /12345|23456/.test(different) ? 40 : 0,
    yahtzee: isYahtzee ? 50 : 0,
    chance: sum,
  };
  return { allowed, points: points[turn.row] as number, extra, joker };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Plays one game, and checks every step. It does not use `expect`, which is slow in a big loop. */
function playAtRandom(seed: number) {
  const random = seeded(seed);
  const below = (limit: number) => Math.floor(random() * limit);
  // Every mix of 1 to 6 players, saved rolls on or off, and fair or loaded dice comes along.
  const numberOfPlayers = 1 + (seed % 6);
  const withSavedRolls = Math.floor(seed / 6) % 2 === 1;
  // In half of the games the dice are loaded, because jokers are rare with fair ones.
  const loaded = Math.floor(seed / 12) % 2 === 1;
  let favourite = 1;
  const rollDie = () => (loaded && random() < 0.8 ? favourite : 1 + below(6)) as Die;

  let game: GameState = startGame({ players: numberOfPlayers, withSavedRolls });
  const log: Scored[] = [];
  const problem = (text: string): never => {
    throw new Error(`Seed ${seed}, after ${log.length} turns: ${text}`);
  };
  let rolls = 0;

  while (game.turn) {
    const { seat, dice } = game.turn;
    const card = game.players[seat]?.card as Scorecard;
    const mine = log.filter((turn) => turn.seat === seat);
    const act = (action: Action) => play(frozen(game), action, rollDie);

    // Saved rolls are regular rolls that were not used, minus those used after the third roll.
    const saved = withSavedRolls ? add(mine.map((turn) => 3 - turn.rolls)) : 0;
    const mayRoll = rolls < 3 + saved && !game.turn.held.every(Boolean);
    const use = rolls < 3 ? 'regular' : 'saved';
    if (nextRoll(game) !== (mayRoll ? use : null)) problem(`next roll is ${nextRoll(game)}`);

    let action: Action = { type: 'roll' };
    if (dice && random() < 0.4) {
      const held = [0, 0, 0, 0, 0].map(() => random() < 0.5) as [
        boolean,
        boolean,
        boolean,
        boolean,
        boolean,
      ];
      action = { type: 'hold', held };
    } else if (dice && (!mayRoll || random() < 0.3)) {
      // The second count agrees on every row: what it is worth, and if it may be chosen.
      const offered = choices(card, dice);
      const expected = ROWS.flatMap((row) => {
        const { allowed, points, extra } = count({ seat, dice: [...dice], row, rolls }, mine);
        if (!allowed && act({ type: 'score', row }).ok) problem(`${row} was not refused`);
        return allowed ? [{ row, points, extraYahtzee: extra }] : [];
      });
      if (!same(offered, expected)) problem(`choices for ${dice}: ${JSON.stringify(offered)}`);
      const row = offered[below(offered.length)]?.row as Row;
      action = { type: 'score', row };
      log.push({ seat, dice: [...dice], row, rolls });
      rolls = 0;
      favourite = 1 + below(6);
    }
    if (action.type === 'roll') rolls++;
    const result = act(action);
    if (!result.ok) return problem(`${JSON.stringify(action)} was refused: ${result.reason}`);
    game = result.state;
    // In some of the games every step is saved and read back, and the game goes on from there.
    if (seed % 5 === 0) {
      const read = readGame(JSON.parse(JSON.stringify(game)));
      if (!read.ok) return problem(`cannot be read back: ${JSON.stringify(game)}`);
      game = read.state;
    }
  }
  return { game, log };
}

test('thousands of random games end with every row filled and the right total', () => {
  let jokers = 0;
  let extras = 0;
  let bonuses = 0;
  for (let seed = 0; seed < 2_000; seed++) {
    const { game, log } = playAtRandom(seed);
    const results = game.players.map((player, seat) => {
      const turns = log.filter((turn) => turn.seat === seat);
      const counted = turns.map((turn, index) => ({
        ...turn,
        ...count(turn, turns.slice(0, index)),
      }));
      expect(turns.map(({ row }) => row).sort()).toEqual([...ROWS].sort());
      const upper = add(counted.filter(({ row }) => UPPER.includes(row)).map((t) => t.points));
      const extra = counted.filter((turn) => turn.extra).length;
      const all = add(counted.map(({ points }) => points));
      const total = all + (upper >= 63 ? 35 : 0) + 100 * extra;
      expect(totals(player.card).total, `seed ${seed}, seat ${seat}`).toBe(total);
      const unused = add(turns.map((turn) => 3 - turn.rolls));
      expect(player.savedRolls).toBe(game.withSavedRolls ? unused : 0);
      jokers += counted.filter((turn) => turn.joker).length;
      extras += extra;
      bonuses += upper >= 63 ? 1 : 0;
      return total;
    });
    const best = Math.max(...results);
    expect(winners(game)).toEqual(results.flatMap((total, seat) => (total === best ? [seat] : [])));
  }
  // Otherwise the games would say little about these rules.
  expect(Math.min(jokers, extras, bonuses)).toBeGreaterThan(100);
}, 60_000);
