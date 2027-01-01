import type {
  Action,
  Dice,
  Die,
  GameState,
  Player,
  RollDie,
  Row,
  Scorecard,
  Turn,
} from '../game/index.ts';
import { choices, play, ROWS, scoreRow, startGame, totals } from '../game/index.ts';
import { seededDie } from '../game/testing.ts';
import { diceOf, FULL_SETS, findHolds, newHolds, setOf } from './dice-sets.ts';
import type { BotLevel } from './index.ts';
import { chooseAction } from './index.ts';
import { costOf, weigh } from './look-ahead.ts';
import { mediumOutlook } from './medium.ts';

/** Playing and checking bots in tests. */

/**
 * Lets a bot finish the turn that is going on. Gives what it did, every roll it made, the regular rolls
 * it did not use, and the game after the turn.
 */
export function finishTurn(level: BotLevel, state: GameState, rollDie: RollDie) {
  const actions: Action[] = [];
  const rolled: Dice[] = [];
  let now = state;
  let rollsLeft = 0;
  while (actions.at(-1)?.type !== 'score') {
    const action = chooseAction(level, now);
    const result = play(now, action, rollDie);
    if (!result.ok) throw new Error(`${level} wanted ${JSON.stringify(action)}: ${result.reason}`);
    actions.push(action);
    if (action.type === 'score') rollsLeft = now.turn?.rollsLeft ?? 0;
    now = result.state;
    if (action.type === 'roll' && now.turn?.dice) rolled.push(now.turn.dice);
    if (actions.length > 100) throw new Error(`${level} does not stop`);
  }
  return { actions, rolled, rollsLeft, state: now };
}

/** The results of a bot that plays alone. Another `seed` gives other dice. */
export function pointsOf(
  level: BotLevel,
  options: { games: number; withSavedRolls: boolean; seed?: number },
): readonly number[] {
  const rollDie = seededDie(options.seed ?? options.games);
  return Array.from({ length: options.games }, () => {
    let state = startGame({ players: 1, withSavedRolls: options.withSavedRolls });
    while (state.turn) state = finishTurn(level, state, rollDie).state;
    return totals((state.players[0] as Player).card).total;
  });
}

/** Every turn of these games, as someone who watches would see it. */
export function turnsOf(level: BotLevel, options: { games: number; withSavedRolls: boolean }) {
  const rollDie = seededDie(options.games);
  return Array.from({ length: options.games }, () => {
    const turns = [];
    let state = startGame({ players: 1, withSavedRolls: options.withSavedRolls });
    while (state.turn) {
      const { card } = state.players[0] as Player;
      const { actions, rolled, rollsLeft, state: end } = finishTurn(level, state, rollDie);
      const action = actions.at(-1) as Extract<Action, { type: 'score' }>;
      const inThatRow = rolled
        .flatMap((dice) => choices(card, dice))
        .filter(({ row }) => row === action.row)
        .map(({ points }) => points);
      turns.push({
        row: action.row,
        points: totals((end.players[0] as Player).card).total - totals(card).total,
        /** The most that this row was worth during the turn. */
        mostSeen: Math.max(...inThatRow),
        rolled,
        rollsLeft,
      });
      state = end;
    }
    return turns;
  }).flat();
}

/** Every moment in these games at which a bot has just rolled and must decide. */
export function* decisionsOf(
  level: BotLevel,
  options: { games: number; withSavedRolls: boolean },
): Generator<GameState> {
  const rollDie = seededDie(options.games);
  for (let game = 0; game < options.games; game++) {
    let state = startGame({ players: 1, withSavedRolls: options.withSavedRolls });
    while (state.turn) {
      const action = chooseAction(level, state);
      const result = play(state, action, rollDie);
      if (!result.ok) throw new Error(`${level} wanted ${JSON.stringify(action)}`);
      state = result.state;
      if (action.type === 'roll') yield state;
    }
  }
}

/** Medium looks ahead over the whole turn, so it can say what every action costs. */
export const costByMedium = (state: GameState, action: Action): number =>
  costOf(state, action, weigh(state, mediumOutlook()));

/** If a bot scores a full house, a straight or a Yahtzee. Easy always takes those, whatever that costs. */
export function takesComplete({ players, turn }: GameState, action: Action): boolean {
  const { dice } = turn as Turn & { dice: Dice };
  const found = choices((players[0] as Player).card, dice).find(
    ({ row }) => action.type === 'score' && row === action.row,
  );
  const complete: readonly Row[] = ['fullHouse', 'smallStraight', 'largeStraight', 'yahtzee'];
  return found !== undefined && found.points > 0 && complete.includes(found.row);
}

/** The dice that stay for the next roll. All of them when the turn ends. */
export function keptBy({ turn }: GameState, action: Action): readonly Die[] {
  const { dice, held } = turn as Turn & { dice: Dice };
  if (action.type === 'score') return dice;
  const places = action.type === 'hold' ? action.held : held;
  return dice.filter((_, place) => places[place]);
}

/** If a bot rolls with no chance to get a point after it, while another hold has one. */
export function isHopeless(state: GameState, action: Action): boolean {
  const { dice, rollsLeft } = state.turn as Turn & { dice: Dice };
  const { card, savedRolls } = state.players[0] as Player;
  // Before the last roll there is always a chance.
  if (action.type === 'score' || rollsLeft + savedRolls !== 1) return false;
  const canScore = newHolds();
  const scores = Array.from({ length: FULL_SETS }, (_, set) =>
    choices(card, diceOf(set)).some(({ points, extraYahtzee }) => points > 0 || extraYahtzee),
  );
  findHolds(Float64Array.from(scores, Number), canScore);
  const own = canScore.best[setOf(dice)] as number;
  return canScore.averages[setOf(keptBy(state, action))] === 0 && own > 0;
}

export const average = (numbers: readonly number[]) =>
  numbers.reduce((total, number) => total + number, 0) / numbers.length;

const FACES = ['1', '2', '3', '4', '5', '6'];
const sorted = (dice: string) => [...dice].sort().join('');
const without = (dice: string) =>
  [...dice]
    .map((_, i) => dice.slice(0, i) + dice.slice(i + 1))
    .filter((one, i, all) => all.indexOf(one) === i);

const keyOfCard = (card: Scorecard) => {
  const empty = ROWS.filter((row) => card.rows[row] === null);
  return `${empty} ${totals(card).upper} ${card.rows.yahtzee === 50}`;
};

/**
 * What the best play gives on average, worked out in another way than the bots do: simple, slow, and
 * only for cards with few empty rows.
 */
export function exactAnswers(withSavedRolls: boolean) {
  const known = new Map<string, number>();
  const remember = (key: string, work: () => number): number => {
    const value = known.get(key) ?? work();
    known.set(key, value);
    return value;
  };
  const keys = new WeakMap<Scorecard, string>();
  const keyOf = ({ card, savedRolls }: Player) => {
    const key = keys.get(card) ?? keyOfCard(card);
    keys.set(card, key);
    return `${key} ${savedRolls}`;
  };

  /** What the rest of the game gives, from the start of this player's turn. */
  const restOfGame = (player: Player): number =>
    Object.values(player.card.rows).includes(null)
      ? remember(`game ${keyOf(player)}`, () => afterHolding(player, '', 3))
      : 0;

  /** What it gives to hold these dice and roll the others. `rollsLeft` is before that roll. */
  const afterHolding = (player: Player, held: string, rollsLeft: number): number => {
    const left = rollsLeft > 0 ? rollsLeft - 1 : 0;
    const savedRolls = player.savedRolls - (rollsLeft > 0 ? 0 : 1);
    const after = { ...player, savedRolls };
    const average = (dice: string): number =>
      dice.length === 5
        ? withDice(after, dice, left)
        : remember(`hold ${dice} ${left} ${keyOf(after)}`, () =>
            FACES.reduce((total, face) => total + average(sorted(dice + face)) / 6, 0),
          );
    return average(held);
  };

  const stopping = ({ card, savedRolls }: Player, dice: string, rollsLeft: number): number => {
    const five = [...dice].map(Number) as unknown as Dice;
    return Math.max(
      ...choices(card, five).map(({ row }) => {
        const after = scoreRow(card, five, row);
        const saved = savedRolls + (withSavedRolls ? rollsLeft : 0);
        return (
          totals(after).total - totals(card).total + restOfGame({ card: after, savedRolls: saved })
        );
      }),
    );
  };

  const withDice = (player: Player, dice: string, rollsLeft: number): number =>
    remember(`dice ${dice} ${rollsLeft} ${keyOf(player)}`, () => {
      const stop = stopping(player, dice, rollsLeft);
      if (rollsLeft + player.savedRolls === 0) return stop;
      let holds = new Set([dice]);
      let best = stop;
      for (let size = 4; size >= 0; size--) {
        holds = new Set([...holds].flatMap(without));
        for (const held of holds) best = Math.max(best, afterHolding(player, held, rollsLeft));
      }
      return best;
    });

  return { restOfGame, withDice, stopping, afterHolding };
}
