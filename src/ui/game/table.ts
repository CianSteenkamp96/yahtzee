import type { Choice, GameState, Held, Row, Scorecard, Turn } from '../../game/index.ts';
import { choices, EXTRA_YAHTZEE_POINTS, nextRoll, ROWS, totals } from '../../game/index.ts';
import type { View } from '../../session/index.ts';
import type { Score } from './words.ts';
import {
  calledOf,
  filledIn,
  fullNameOf,
  levelOf,
  nameOf,
  peopleIn,
  pointsOf,
  ROW_NAMES,
  roundOf,
  saysBlocked,
  saysScore,
  saysYahtzee,
  shortNameOf,
} from './words.ts';

export type Player = {
  readonly seat: number;
  readonly name: string;
  readonly shortName: string;
  /** For a screen reader, also with the level of a bot. */
  readonly fullName: string;
  readonly isBot: boolean;
  readonly card: Scorecard;
  readonly total: number;
};

export type RowView = {
  readonly row: Row;
  readonly name: string;
  /** For a screen reader. */
  readonly label: string;
  /** The points on the card, or `null` while the row is empty. */
  readonly points: number | null;
  /** The points on top that stand in the Yahtzee row, for extra Yahtzees. */
  readonly extra: number;
  /** What it gives for the dice on the table. */
  readonly worth: Choice | null;
  /** The joker rules ask for another row first. */
  readonly blocked: boolean;
  readonly selected: boolean;
  /** If a tap does something. */
  readonly canTap: boolean;
};

export type Button = {
  readonly label: string;
  /** `null` when it cannot be used now. */
  readonly does: 'roll' | 'useSavedRoll' | 'score' | 'hurry' | 'tryAgain' | 'goOnHere' | null;
  /** If it asks for something else first, and should not look like a button. */
  readonly passive: boolean;
};

/** All that a look shows of a game, apart from the dice that fly. */
export type Table = {
  /** In seat order. */
  readonly players: readonly Player[];
  /** Whose card shows: who plays, or who just scored. */
  readonly player: Player;
  readonly round: number;
  readonly rows: readonly RowView[];
  /**
   * Another text for every roll of every game, and the same until the next one. It is made without
   * looking at the dice, so nothing that follows from it can give them away.
   */
  readonly roll: string;
  readonly dice: Turn['dice'];
  readonly held: Held;
  readonly canHold: boolean;
  readonly rollsLeft: number;
  /** `null` when the game is played without them. */
  readonly savedRolls: number | null;
  /** Shows in the place of the dice. */
  readonly sign: { readonly above: string; readonly big: string; readonly below: string } | null;
  /** One line above the dice. */
  readonly line: string | null;
  readonly button: Button;
};

/** What the screen knows besides the view of the session. */
export type Moment = {
  readonly selected: Row | null;
  /** If all dice lie still. Until then nothing may give away the roll. */
  readonly settled: boolean;
  readonly lastScore: Score | null;
  /** Why the last tap did nothing. */
  readonly note: string | null;
};

const NOBODY_HELD: Held = [false, false, false, false, false];

export function playersOf(seats: View['seats'], state: GameState): readonly Player[] {
  return state.players.map(({ card }, seat) => ({
    seat,
    name: nameOf(seats, seat),
    shortName: shortNameOf(seats, seat),
    fullName: fullNameOf(seats, seat),
    isBot: seats[seat]?.kind === 'bot',
    card,
    total: totals(card).total,
  }));
}

export function tableOf(view: View, moment: Moment): Table {
  const { seats, state, scoredBy } = view;
  const { turn } = state;
  const settled = moment.settled && !view.rolling;
  // A slow phone starts the dice late. Then the session is ready before they lie still.
  const canAct = view.canAct && settled;
  const players = playersOf(seats, state);
  const shown = scoredBy ?? turn?.seat ?? 0;
  const player = players[shown] as Player;
  const dice = turn?.dice ?? null;
  const filled = filledIn(player.card);
  const offered = dice && settled ? choices(player.card, dice) : null;
  const canTap = canAct && offered !== null;
  const rows = ROWS.map((row) => rowView(row, player.card, offered, moment.selected, canTap));
  return {
    players,
    player,
    round: scoredBy === null ? roundOf(state) : filled,
    rows,
    roll: rollKey(view),
    dice,
    held: dice && turn ? turn.held : NOBODY_HELD,
    canHold: canAct && dice !== null,
    rollsLeft: turn?.rollsLeft ?? 0,
    savedRolls: state.withSavedRolls ? (state.players[shown]?.savedRolls ?? 0) : null,
    sign: dice ? null : signOf(view, moment.lastScore, filled + 1),
    line: lineOf(view, moment.note, settled),
    button: buttonOf({ ...view, canAct }, rows),
  };
}

/** See `roll` of `Table`. */
export function rollKey({ id, state: { players, turn } }: View): string {
  const filled = players.reduce((sum, { card }) => sum + filledIn(card), 0);
  const saved = turn && players[turn.seat]?.savedRolls;
  return [id, filled, turn?.rollsLeft, saved].join(' ');
}

function rowView(
  row: Row,
  card: Scorecard,
  offered: readonly Choice[] | null,
  selectedRow: Row | null,
  canTap: boolean,
): RowView {
  const points = card.rows[row];
  const worth = offered?.find((choice) => choice.row === row) ?? null;
  const blocked = offered !== null && points === null && !worth;
  const selected = worth !== null && row === selectedRow;
  const name = ROW_NAMES[row];
  const extra = row === 'yahtzee' ? totals(card).extraYahtzeeBonus : 0;
  const says = () => {
    if (points !== null) return `scored ${points}${extra > 0 ? `, plus ${extra}` : ''}`;
    if (blocked) return 'blocked by the joker rules';
    return worth ? `worth ${pointsOf(withExtra(worth))}${selected ? ', selected' : ''}` : 'empty';
  };
  const label = `${name}, ${says()}`;
  return {
    row,
    name,
    label,
    points,
    extra,
    worth,
    blocked,
    selected,
    canTap: canTap && points === null,
  };
}

function signOf(
  { seats, state, scoredBy }: View,
  last: Score | null,
  round: number,
): Table['sign'] {
  if (last && scoredBy === last.seat) {
    const name = calledOf(seats, last.seat);
    return { above: `${name} scored`, big: pointsOf(last), below: `in ${ROW_NAMES[last.row]}` };
  }
  const seat = state.turn?.seat;
  if (seat === undefined) return null;
  const name = nameOf(seats, seat);
  const below = last ? saysScore(seats, last) : '';
  const level = levelOf(seats[seat]);
  if (level) return { above: level, big: name, below };
  if (peopleIn(seats) > 1) {
    const isFirst = state.players.every(({ card }) => filledIn(card) === 0);
    if (isFirst) return { above: 'The first turn is for', big: name, below };
    return { above: 'Pass the phone to', big: name, below };
  }
  return { above: '', big: seats.length > 1 ? 'Your turn' : `Round ${round}`, below };
}

function lineOf({ problem, state, canAct }: View, note: string | null, settled: boolean) {
  if (problem === 'no-storage') return 'Cannot save yet. Keep the app open.';
  if (problem === 'elsewhere') return 'This game went on in another tab.';
  if (!settled) return null;
  if (note) return note;
  const canRoll = nextRoll({ ...state, turn: state.turn && { ...state.turn, held: NOBODY_HELD } });
  if (canAct && state.turn?.held.every(Boolean) && canRoll) return 'Let go of a die to roll again';
  return saysYahtzee(state);
}

function buttonOf(view: View, rows: readonly RowView[]): Button {
  const { problem, state, seats, scoredBy, canAct, hurrying } = view;
  const button = (label: string, does: Button['does'], passive = false) => ({
    label,
    does,
    passive,
  });
  if (problem === 'no-storage') return button('Try again', 'tryAgain');
  if (problem === 'elsewhere') return button('Go on here', 'goOnHere');
  if (state.turn && seats[state.turn.seat]?.kind === 'bot') {
    if (hurrying) return button('Hurrying', null, true);
    // Not in the pause after a score, so that a double tap there does not hurry the bot.
    return button('Faster', scoredBy === null ? 'hurry' : null);
  }
  // In the pause after the last score.
  if (!state.turn) return button('Game over', null, true);
  const worth = rows.find(({ selected }) => selected)?.worth;
  if (worth) return button(`Score ${pointsOf(withExtra(worth))}`, canAct ? 'score' : null);
  const next = nextRoll(state);
  if (!next) return button('Choose a row', null, true);
  return next === 'saved'
    ? button('Use saved roll', canAct ? 'useSavedRoll' : null)
    : button('Roll', canAct ? 'roll' : null);
}

const withExtra = ({ points, extraYahtzee }: Choice) => ({
  points,
  extra: extraYahtzee ? EXTRA_YAHTZEE_POINTS : 0,
});

/** What to say about a row that the joker rules block. */
export const whyBlocked = (rows: readonly RowView[]): string =>
  saysBlocked(rows.flatMap(({ row, worth }) => (worth ? row : [])));
