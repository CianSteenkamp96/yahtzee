import type { BotLevel } from '../bots/index.ts';
import { BOT_LEVELS } from '../bots/index.ts';
import type { Dice, Die, GameState, Row } from '../game/index.ts';
import { isYahtzee, REGULAR_ROLLS, ROWS, totals, winners } from '../game/index.ts';

/** What counting needs of a finished game. A saved game has all of it, and the compiler checks that. */
export type Game = {
  readonly id: string;
  /** Milliseconds since 1970. */
  readonly finishedAt: number | null;
  readonly playedMs: number;
  readonly seats: readonly (
    | { readonly kind: 'person' }
    | { readonly kind: 'bot'; readonly level: BotLevel }
  )[];
  readonly you: number | null;
  readonly state: GameState;
  /** In the order of play. A roll is five characters: what a die shows, or `-` if it was held. */
  readonly turns: readonly { readonly rolls: readonly string[] }[];
};

/** With saved rolls, without them, or both. */
export type Filter = 'all' | 'without' | 'with';

export type Scores = {
  readonly games: number;
  readonly highest: number;
  readonly average: number;
  readonly lowest: number;
  /** In how many games. */
  readonly upperBonuses: number;
};

type Tally = { readonly won: number; readonly lost: number };
type Against = {
  readonly bots: Tally;
  readonly people: Tally;
  /** People and bots in one game. */
  readonly mixed: Tally;
  /** The one that goes on now. */
  readonly streak: { readonly isWon: boolean; readonly games: number };
  readonly longestWon: number;
  readonly longestLost: number;
  readonly mostPlayers: number;
  readonly hardestBot: BotLevel | null;
};

export type LastGame = {
  readonly id: string;
  readonly score: number;
  readonly finishedAt: number;
  readonly withSavedRolls: boolean;
  readonly result: 'won' | 'lost' | 'alone';
};

/** What decision 0012 says, of the games that the filter leaves. */
export type Statistics = {
  /** If there are games with and without saved rolls, whatever the filter says. */
  readonly hasBothKinds: boolean;
  readonly played: number;
  readonly alone: number;
  /** `null` without a game against someone. */
  readonly against: Against | null;
  /** In milliseconds. */
  readonly times: {
    readonly longest: number;
    readonly shortest: number;
    readonly total: number;
  } | null;
  /** Never together, because saved rolls give higher scores. */
  readonly scores: { readonly without: Scores | null; readonly with: Scores | null };
  /** From old to new. */
  readonly last: readonly LastGame[];
  readonly yahtzees: number;
  readonly mostYahtzees: number;
  /** How often each number came up, from 1 to 6. */
  readonly faces: readonly number[];
  readonly rows: Readonly<Record<Row, { readonly average: number; readonly zeros: number }>>;
  readonly savedRolls: {
    readonly most: number;
    readonly used: number;
    readonly games: number;
  } | null;
};

/** How many games the graph shows. */
export const LAST_GAMES = 20;

/** Counts the games in which someone is "you", and only what you did in them. */
export function statisticsOf(games: readonly Game[], filter: Filter): Statistics {
  const mine = games.filter(({ you }) => you !== null);
  const isWith = ({ state }: Game) => state.withSavedRolls;
  const hasBothKinds = mine.some(isWith) && !mine.every(isWith);
  const counted = mine
    .filter((game) => filter === 'all' || isWith(game) === (filter === 'with'))
    .map(countedIn)
    // Two devices with the same games must show the same.
    .sort((a, b) => a.finishedAt - b.finishedAt || (a.id < b.id ? -1 : 1));
  const withOthers = counted.filter(({ result }) => result !== 'alone');
  const withSaved = counted.filter(({ withSavedRolls }) => withSavedRolls);
  const without = counted.filter(({ withSavedRolls }) => !withSavedRolls);
  const yahtzees = counted.map((game) => game.yahtzees);
  return {
    hasBothKinds,
    played: counted.length,
    alone: counted.length - withOthers.length,
    against: againstIn(withOthers),
    times: timesIn(withOthers),
    scores: { without: scoresIn(without), with: scoresIn(withSaved) },
    last: counted.slice(-LAST_GAMES).map(({ id, score, finishedAt, withSavedRolls, result }) => ({
      id,
      score,
      finishedAt,
      withSavedRolls,
      result,
    })),
    yahtzees: sum(yahtzees),
    mostYahtzees: highest(yahtzees),
    faces: FACES.map((_, face) => sum(counted.map(({ faces }) => faces[face] ?? 0))),
    rows: Object.fromEntries(
      ROWS.map((row) => {
        const points = counted.map(({ rows }) => rows[row] ?? 0);
        return [row, { average: average(points), zeros: points.filter((each) => !each).length }];
      }),
    ) as Statistics['rows'],
    savedRolls:
      withSaved.length === 0
        ? null
        : {
            most: highest(withSaved.map(({ mostSaved }) => mostSaved)),
            used: sum(withSaved.map(({ usedSaved }) => usedSaved)),
            games: withSaved.length,
          },
  };
}

const FACES: readonly Die[] = [1, 2, 3, 4, 5, 6];
const sum = (numbers: readonly number[]) => numbers.reduce((total, each) => total + each, 0);
const average = (numbers: readonly number[]) => sum(numbers) / (numbers.length || 1);
const highest = (numbers: readonly number[]) => numbers.reduce((a, b) => Math.max(a, b), 0);
const lowest = (numbers: readonly number[]) =>
  numbers.reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY);

type Counted = ReturnType<typeof countedIn>;

function countedIn({ id, finishedAt, playedMs, seats, you, state, turns }: Game) {
  const winning = winners(state);
  const isWon = you !== null && winning.includes(you);
  const others = seats.filter((_, seat) => seat !== you);
  const beaten = seats.map((seat, index) =>
    isWon && seat.kind === 'bot' && !winning.includes(index) ? BOT_LEVELS.indexOf(seat.level) : -1,
  );
  const card = state.players[you ?? -1]?.card;
  if (!card) throw new RangeError('This game has no card for "you"');
  const points = totals(card);
  return {
    id,
    finishedAt: finishedAt ?? 0,
    playedMs,
    withSavedRolls: state.withSavedRolls,
    players: seats.length,
    others: opponentsOf(others),
    result: others.length === 0 ? ('alone' as const) : isWon ? ('won' as const) : ('lost' as const),
    /** The place in `BOT_LEVELS`, or -1. */
    hardestBot: Math.max(...beaten),
    rows: card.rows,
    score: points.total,
    hasUpperBonus: points.upperBonus > 0,
    ...rollsIn(turns.filter((_, index) => index % seats.length === you)),
  };
}

function opponentsOf(others: Game['seats']): 'bots' | 'people' | 'mixed' {
  const bots = others.filter(({ kind }) => kind === 'bot').length;
  if (bots === 0) return 'people';
  return bots === others.length ? 'bots' : 'mixed';
}

/** What follows from the rolls of one player in one game. */
function rollsIn(turns: Game['turns']) {
  const faces = FACES.map(() => 0);
  let yahtzees = 0;
  let saved = 0;
  let mostSaved = 0;
  let usedSaved = 0;
  for (const { rolls } of turns) {
    // The first roll of a turn throws all five.
    const dice: [...Dice] = [1, 1, 1, 1, 1];
    for (const roll of rolls) {
      for (const [place, shown] of [...roll].entries()) {
        const die = FACES.find((face) => `${face}` === shown);
        // It was held, so it did not come up again.
        if (!die) continue;
        dice[place] = die;
        faces[die - 1] = (faces[die - 1] ?? 0) + 1;
      }
    }
    if (isYahtzee(dice)) yahtzees++;
    const left = REGULAR_ROLLS - rolls.length;
    saved += left;
    mostSaved = Math.max(mostSaved, saved);
    usedSaved += Math.max(-left, 0);
  }
  return { faces, yahtzees, mostSaved, usedSaved };
}

function againstIn(games: readonly Counted[]): Against | null {
  const last = games.at(-1);
  if (!last) return null;
  const tally = (kind: Counted['others']): Tally => {
    const these = games.filter(({ others }) => others === kind);
    const won = these.filter(({ result }) => result === 'won').length;
    return { won, lost: these.length - won };
  };
  const longest = { won: 0, lost: 0, alone: 0 };
  let streak = 0;
  for (const [index, { result }] of games.entries()) {
    streak = result === games[index - 1]?.result ? streak + 1 : 1;
    longest[result] = Math.max(longest[result], streak);
  }
  return {
    bots: tally('bots'),
    people: tally('people'),
    mixed: tally('mixed'),
    streak: { isWon: last.result === 'won', games: streak },
    longestWon: longest.won,
    longestLost: longest.lost,
    mostPlayers: highest(games.map(({ players }) => players)),
    hardestBot: BOT_LEVELS[games.reduce((a, b) => Math.max(a, b.hardestBot), -1)] ?? null,
  };
}

function timesIn(games: readonly Counted[]): Statistics['times'] {
  if (games.length === 0) return null;
  const times = games.map(({ playedMs }) => playedMs);
  return { longest: highest(times), shortest: lowest(times), total: sum(times) };
}

function scoresIn(games: readonly Counted[]): Scores | null {
  if (games.length === 0) return null;
  const scores = games.map(({ score }) => score);
  return {
    games: games.length,
    highest: highest(scores),
    average: average(scores),
    lowest: lowest(scores),
    upperBonuses: games.filter(({ hasUpperBonus }) => hasUpperBonus).length,
  };
}
