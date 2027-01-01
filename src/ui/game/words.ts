/** What the game says, on screen and to a screen reader. */
import type { GameState, Row, Scorecard } from '../../game/index.ts';
import {
  choices,
  isJoker,
  isYahtzee,
  nextRoll,
  ROWS,
  totals,
  UPPER_BONUS,
  UPPER_BONUS_FROM,
  UPPER_ROWS,
} from '../../game/index.ts';
import type { Seat, Step } from '../../session/index.ts';
import { cut, isGiven, isSame } from '../setup.ts';

export const ROW_NAMES: Record<Row, string> = {
  ones: 'Ones',
  twos: 'Twos',
  threes: 'Threes',
  fours: 'Fours',
  fives: 'Fives',
  sixes: 'Sixes',
  threeOfAKind: 'Three of a kind',
  fourOfAKind: 'Four of a kind',
  fullHouse: 'Full house',
  smallStraight: 'Small straight',
  largeStraight: 'Large straight',
  yahtzee: 'Yahtzee',
  chance: 'Chance',
};

type Seats = readonly Seat[];

export const peopleIn = (seats: Seats) => seats.filter(({ kind }) => kind === 'person').length;

/** The only person in a game. Sentences call them "You". */
const isYou = (seats: Seats, seat: number) =>
  seats[seat]?.kind === 'person' && peopleIn(seats) === 1;

/** The name that was typed. The only person is "You" without one. */
export function nameOf(seats: Seats, seat: number): string {
  const name = seats[seat]?.name ?? '';
  return isYou(seats, seat) && isGiven(name) ? 'You' : name;
}

/** How a sentence calls someone. People can name a bot themselves, so the name alone does not tell. */
export const calledOf = (seats: Seats, seat: number): string =>
  isYou(seats, seat) ? 'You' : `${seats[seat]?.kind === 'bot' ? 'Bot ' : ''}${nameOf(seats, seat)}`;

const SHORT = 5;
/** Where there is little room. Two long names that start the same get the number of their seat. */
export function shortNameOf(seats: Seats, seat: number): string {
  const short = seats.map((_, each) => {
    const name = nameOf(seats, each).replace(/^Player (\d)$/, 'P$1');
    return cut(name, SHORT) === name ? name : `${cut(name, SHORT - 1)}…`;
  });
  const mine = short[seat] ?? '';
  const isTwice = short.some((other, each) => each !== seat && isSame(other, mine));
  return isTwice ? `${cut(mine, SHORT - 2)}${seat + 1}` : mine;
}

export const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as const;
export const levelOf = (seat: Seat | undefined): string | null =>
  seat?.kind === 'bot' ? `${LEVEL_NAMES[seat.level]} bot` : null;

/** A bot is always called a bot. */
export const fullNameOf = (seats: Seats, seat: number): string =>
  [nameOf(seats, seat), levelOf(seats[seat])?.toLowerCase()].filter(Boolean).join(', ');

const list = (words: readonly string[]) =>
  words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

export const filledIn = (card: Scorecard) => ROWS.filter((row) => card.rows[row] !== null).length;

/** The round that is on, from 1. */
export function roundOf({ players, turn }: GameState): number {
  const card = players[turn?.seat ?? 0]?.card;
  return Math.min((card ? filledIn(card) : 0) + 1, ROWS.length);
}

/** A score as it landed on a card. */
export type Score = {
  readonly seat: number;
  readonly row: Row;
  readonly points: number;
  /** The points on top for an extra Yahtzee, or 0. */
  readonly extra: number;
};

export function scoreIn({ action, seat, before, after }: Step): Score | null {
  const [old, card] = [before.players[seat]?.card, after.players[seat]?.card];
  if (action.type !== 'score' || !old || !card) return null;
  const extra = totals(card).extraYahtzeeBonus - totals(old).extraYahtzeeBonus;
  return { seat, row: action.row, points: card.rows[action.row] ?? 0, extra };
}

export const pointsOf = ({ points, extra }: Pick<Score, 'points' | 'extra'>) =>
  extra > 0 ? `${points} + ${extra}` : `${points}`;

export const saysScore = (seats: Seats, score: Score) =>
  `${calledOf(seats, score.seat)} scored ${pointsOf(score)} in ${ROW_NAMES[score.row]}`;

/** What is special about the dice on the table. */
export function saysYahtzee({ players, turn }: GameState): string | null {
  const card = turn && players[turn.seat]?.card;
  if (!card || !turn.dice || !isYahtzee(turn.dice)) return null;
  if (!isJoker(card, turn.dice)) return 'Yahtzee!';
  return choices(card, turn.dice).some(({ extraYahtzee }) => extraYahtzee)
    ? 'Extra Yahtzee, and a joker'
    : 'This Yahtzee is a joker';
}

/** Why an empty row cannot be chosen: the joker rules ask for other rows first. */
export function saysBlocked(allowed: readonly Row[]): string {
  const [first] = allowed;
  const isUpper = first !== undefined && UPPER_ROWS.includes(first);
  return isUpper
    ? `A joker goes in ${ROW_NAMES[first]} first`
    : 'A joker goes in the lower half first';
}

/** The upper bonus, or how far it is. */
export function bonusOf(card: Scorecard): { text: string; label: string; earned: boolean } {
  const { upper, upperBonus } = totals(card);
  if (upperBonus > 0)
    return { text: `${UPPER_BONUS}`, label: `Bonus: ${UPPER_BONUS}`, earned: true };
  const label = `Bonus: ${upper} of the ${UPPER_BONUS_FROM} points that it needs`;
  return { text: `${upper} / ${UPPER_BONUS_FROM}`, label, earned: false };
}

/** Who has to play now, and what the people around the phone have to do for that. */
export function saysTurn(seats: Seats, { turn }: GameState): string {
  if (!turn) return 'The game is over';
  if (isYou(seats, turn.seat)) return 'Your turn';
  const name = calledOf(seats, turn.seat);
  return seats[turn.seat]?.kind === 'bot' ? `${name} plays` : `Pass the phone to ${name}`;
}

/**
 * What a screen reader says after a step. Only when the dice lie still, or it would give away a roll.
 * `null` when the person just did it and knows, or when it would be too much.
 */
export function saysStep(step: Step, seats: Seats, hurrying: boolean): string | null {
  const { seat, action, after } = step;
  const name = calledOf(seats, seat);
  const isBot = seats[seat]?.kind === 'bot';
  const score = scoreIn(step);
  if (score) {
    const next =
      after.turn && seats[after.turn.seat]?.kind === 'bot' ? null : saysTurn(seats, after);
    return [saysScore(seats, score), next].filter(Boolean).join('. ');
  }
  const { turn } = after;
  if (hurrying || !turn?.dice) return null;
  if (action.type === 'roll') {
    const left = nextRoll(after) === 'regular' ? turn.rollsLeft : 0;
    const rolls = left === 1 ? '1 roll left' : `${left || 'No'} rolls left`;
    const dice = turn.dice.join(', ');
    return [isBot ? `${name} rolled ${dice}` : dice, saysYahtzee(after), isBot ? null : rolls]
      .filter(Boolean)
      .join('. ')
      .replace('!.', '!');
  }
  const held = turn.dice.filter((_, place) => turn.held[place]);
  return isBot ? `${name} holds ${held.join(', ') || 'nothing'}` : null;
}

/** The end of a game, in big and small. */
export function saysEnd(
  seats: Seats,
  { players }: GameState,
  winning: readonly number[],
): { big: string; small: string } {
  const points = players.map(({ card }) => totals(card).total);
  const [winner = 0] = winning;
  const best = points[winner] ?? 0;
  if (seats.length === 1) return { big: `${best}`, small: 'points' };
  if (winning.length > 1) {
    const names = winning.map((seat) => calledOf(seats, seat));
    return { big: 'Shared win', small: `${list(names)}, ${best} points` };
  }
  const second = Math.max(...points.filter((_, seat) => seat !== winner));
  return {
    big: isYou(seats, winner) ? 'You win' : `${calledOf(seats, winner)} wins`,
    small: `${best} points, ${best - second} ahead`,
  };
}
