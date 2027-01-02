import type { BotLevel } from '../bots/index.ts';
import { MAX_PLAYERS } from '../game/index.ts';
import type { Seat, Setup, View } from '../session/index.ts';
import type { NextGame } from './settings.ts';

const BOT_NAMES = ['Dot', 'Pip', 'Bolt', 'Robin', 'Otto'];
const LONGEST_NAME = 12;

export type DraftPlayer = {
  /** Stays the same when the order changes. */
  readonly key: number;
  readonly kind: Seat['kind'];
  /** As it was typed. Empty is fine: then `shownName` says what it will be. */
  readonly name: string;
  /** Only used for a bot. */
  readonly level: BotLevel;
};

/** A setup while someone is still changing it. */
export type Draft = {
  readonly players: readonly DraftPlayer[];
  /** The `key` of the person whose statistics this device keeps, or nobody. */
  readonly you: number | null;
  /** If it is nobody because that person was removed. Otherwise someone chose it. */
  readonly hasYouLeft?: boolean;
  readonly withSavedRolls: boolean;
};

const person = (key: number, name = ''): DraftPlayer => ({
  key,
  kind: 'person',
  name,
  level: 'medium',
});

const FIRST: Draft = {
  players: [person(0), { key: 1, kind: 'bot', name: 'Dot', level: 'medium' }],
  you: 0,
  withSavedRolls: false,
};

const lettersOf = (text: string) =>
  Array.from(new Intl.Segmenter().segment(text), ({ segment }) => segment);
/** Whole letters, also when one is made of several characters. */
export const cut = (text: string, most: number) => lettersOf(text).slice(0, most).join('').trim();

export const isSame = (one: string, other: string) => one.toLowerCase() === other.toLowerCase();
/** If it is what the app calls someone without a name. */
export const isGiven = (name: string) => /^(you|player \d)$/i.test(name);

/** The name as we keep it, or nothing if there is none to keep. */
export function cleanName(typed: string): string {
  const name = cut(typed.normalize().replace(/\s+/g, ' ').trim(), LONGEST_NAME);
  return /[\p{L}\p{N}\p{P}\p{S}]/u.test(name) && !isGiven(name) ? name : '';
}

const isPerson = ({ kind }: { kind: Seat['kind'] }) => kind === 'person';

/** What was chosen before this game. */
const setupIn = ({ seats, you, state }: View): Setup => ({
  seats,
  you,
  withSavedRolls: state.withSavedRolls,
});

/** A setup, to change it. */
export function draftOf(setup: Setup): Draft {
  const players = setup.seats.map((seat, key) => ({
    ...person(key, cleanName(seat.name)),
    ...(seat.kind === 'bot' && { kind: seat.kind, level: seat.level }),
  }));
  return { players, you: setup.you, withSavedRolls: setup.withSavedRolls };
}

/** What everyone is called: who has no name gets one, and who has the same name gets a number. */
function namesOf({ players }: Draft): readonly string[] {
  const typed = players.map(({ name }) => cleanName(name));
  const taken = typed.filter(Boolean);
  const isTaken = (name: string) => taken.some((other) => isSame(name, other));
  const give = (name: string) => {
    taken.push(name);
    return name;
  };
  let people = 0;
  return players.map(({ kind }, place) => {
    if (kind === 'person') people++;
    const name = typed[place];
    if (!name) {
      if (kind === 'person') return `Player ${people}`;
      return give(BOT_NAMES.find((free) => !isTaken(free)) ?? 'Bot');
    }
    if (typed.findIndex((other) => isSame(name, other)) === place) return name;
    for (let number = 2; ; number++) {
      const other = `${cut(name, LONGEST_NAME - 2)} ${number}`;
      if (!isTaken(other)) return give(other);
    }
  });
}

/** What the page shows: the only person is "You" without a name. */
export function shownNames(draft: Draft): readonly string[] {
  const isAlone = draft.players.filter(isPerson).length === 1;
  return namesOf(draft).map((name, place) =>
    isAlone && draft.players[place]?.kind === 'person' && isGiven(name) ? 'You' : name,
  );
}

/** What the page says about them. A bot can have any name, so its name alone does not tell. */
export const calledNames = (draft: Draft): readonly string[] =>
  shownNames(draft).map((name, place) =>
    draft.players[place]?.kind === 'bot' ? `Bot ${name}` : name,
  );

export function setupOf(draft: Draft): Setup {
  const names = namesOf(draft);
  const seats = draft.players.map(({ kind, level }, place): Seat => {
    const name = names[place] ?? '';
    return kind === 'bot' ? { kind, name, level } : { kind, name };
  });
  const you = draft.players.findIndex(({ key }) => key === draft.you);
  return { seats, you: you < 0 ? null : you, withSavedRolls: draft.withSavedRolls };
}

/**
 * What was changed for the next game, or `null`. It only counts until another game starts, also one that started in
 * another tab or in an older version, which do not know of it.
 */
export const changedSetup = (nextGame: NextGame | null, last: View | null): Setup | null =>
  nextGame && nextGame.after === (last?.id ?? null) ? nextGame.setup : null;

/** The next game: as it was changed, or the same as the last one. The first time it is you and a bot. */
export function nextSetup(nextGame: NextGame | null, last: View | null): Setup {
  const setup = changedSetup(nextGame, last) ?? (last && setupIn(last));
  return setupOf(setup ? draftOf(setup) : FIRST);
}

export const isFull = ({ players }: Draft) => players.length >= MAX_PLAYERS;
/** The last person stays, because a game needs one. */
export const canRemove = ({ players }: Draft, { kind }: DraftPlayer) =>
  kind === 'bot' || players.filter(isPerson).length > 1;

/** A new bot plays like the last one. */
export function addPlayer(draft: Draft, kind: Seat['kind']): Draft {
  if (isFull(draft)) return draft;
  const { players } = draft;
  const key = Math.max(...players.map((player) => player.key)) + 1;
  const last = players.findLast((player) => player.kind === 'bot');
  const more = { ...person(key), kind, level: last?.level ?? 'medium' };
  const name =
    kind === 'bot' ? (namesOf({ ...draft, players: [...players, more] }).at(-1) ?? '') : '';
  return { ...draft, players: [...players, { ...more, name }] };
}

/** By hand, so it also stays when people go. */
export const chooseYou = (draft: Draft, you: number | null): Draft => ({
  ...draft,
  you,
  hasYouLeft: false,
});

/**
 * Nobody takes the place of "you" by themselves, because that could be a guest. Only the last person without a name
 * does, because the page calls them "You".
 */
export function removePlayer(draft: Draft, key: number): Draft {
  const gone = draft.players.find((player) => player.key === key);
  if (!gone || !canRemove(draft, gone)) return draft;
  const players = draft.players.filter((player) => player !== gone);
  const hasYouLeft = draft.you === key || draft.hasYouLeft === true;
  if (!hasYouLeft) return { ...draft, players };
  const [only, ...others] = players.filter(isPerson);
  const isCalledYou = only && others.length === 0 && !cleanName(only.name);
  return { ...draft, players, you: isCalledYou ? only.key : null, hasYouLeft: !isCalledYou };
}

export function moveUp(draft: Draft, key: number): Draft {
  const place = draft.players.findIndex((player) => player.key === key);
  const [before, moved] = [draft.players[place - 1], draft.players[place]];
  if (!before || !moved) return draft;
  return { ...draft, players: draft.players.with(place - 1, moved).with(place, before) };
}

export const changePlayer = (
  draft: Draft,
  key: number,
  change: { readonly name?: string; readonly level?: BotLevel },
): Draft => ({
  ...draft,
  players: draft.players.map((player) => (player.key === key ? { ...player, ...change } : player)),
});
