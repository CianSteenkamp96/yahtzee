import { describe, expect, test } from 'vitest';
import type { Setup } from '../session/index.ts';
import { viewOf } from './game/testing.ts';
import type { Draft } from './setup.ts';
import {
  addPlayer,
  calledNames,
  canRemove,
  changedSetup,
  changePlayer,
  chooseYou,
  cleanName,
  draftOf,
  isFull,
  moveUp,
  nextSetup,
  removePlayer,
  setupOf,
  shownNames,
} from './setup.ts';

/** The first time. */
const FIRST = draftOf(nextSetup(null, null));
const people = (...names: string[]): Draft =>
  draftOf({
    seats: names.map((name) => ({ kind: 'person', name })),
    you: 0,
    withSavedRolls: false,
  });
/** As if each name was typed on the page. */
const typed = (...names: string[]) => setupOf(people(...names)).seats.map(({ name }) => name);

test('the first time it is you and a medium bot, without saved rolls', () => {
  expect(shownNames(FIRST)).toEqual(['You', 'Dot']);
  expect(setupOf(FIRST)).toMatchObject({
    seats: [{ kind: 'person' }, { kind: 'bot', name: 'Dot', level: 'medium' }],
    you: 0,
    withSavedRolls: false,
  });
});

test.each([null, 0, 1])('playing again keeps whose statistics count: %s', (you) => {
  const seats = [
    { kind: 'person', name: 'Anna' },
    { kind: 'person', name: 'Ben' },
  ] as const;
  const view = { ...viewOf({ seats, withSavedRolls: true }), you };
  expect(nextSetup(null, view)).toEqual({ seats, you, withSavedRolls: true });
});

describe('what was changed for the next game', () => {
  const setup: Setup = {
    seats: [
      { kind: 'person', name: 'Anna' },
      { kind: 'bot', name: 'Dot', level: 'easy' },
    ],
    you: null,
    withSavedRolls: true,
  };
  const last = { ...viewOf(), id: 'this' };
  test('counts before the first game, and after the game that was the last one then', () => {
    expect(nextSetup({ after: null, setup }, null)).toEqual(setup);
    expect(nextSetup({ after: 'this', setup }, last)).toEqual(setup);
  });
  test.each([null, 'older'])('does not count once another game came after %s', (after) => {
    expect(changedSetup({ after, setup }, last)).toBeNull();
    expect(nextSetup({ after, setup }, last).seats).toHaveLength(1);
  });
  test('does not count when that game is not there any more', () => {
    expect(changedSetup({ after: 'this', setup }, null)).toBeNull();
  });
});

test('the last setup comes back as it was', () => {
  const last: Setup = {
    seats: [
      { kind: 'bot', name: 'Anna', level: 'hard' },
      { kind: 'person', name: 'Ben' },
      { kind: 'person', name: 'Cleo' },
    ],
    you: 2,
    withSavedRolls: true,
  };
  expect(setupOf(draftOf(last))).toEqual(last);
});

describe('at most six play, and at least one person', () => {
  test('nobody can be added to six', () => {
    let draft = FIRST;
    for (let more = 0; more < 9; more++) draft = addPlayer(draft, more % 2 ? 'person' : 'bot');
    expect(draft.players).toHaveLength(6);
    expect(isFull(draft)).toBe(true);
    expect(new Set(shownNames(draft)).size).toBe(6);
  });
  test('the last person stays, and every bot can go', () => {
    const draft = FIRST;
    expect(draft.players.map((player) => canRemove(draft, player))).toEqual([false, true]);
    expect(removePlayer(draft, 0)).toBe(draft);
    expect(shownNames(removePlayer(draft, 1))).toEqual(['You']);
  });
});

describe('the order', () => {
  test('moving someone up changes places with who came before', () => {
    const draft = people('Anna', 'Ben', 'Cleo');
    expect(shownNames(moveUp(draft, 2))).toEqual(['Anna', 'Cleo', 'Ben']);
    expect(moveUp(draft, 0)).toBe(draft);
  });
});

describe('"you"', () => {
  test('moves along when the order changes, and when people are added', () => {
    const draft = addPlayer(moveUp(people('Anna', 'Ben'), 1), 'person');
    expect(setupOf(draft).you).toBe(1);
  });
  test('is nobody after that person is removed, also when one person is left', () => {
    const draft = removePlayer(people('Anna', 'Ben'), 0);
    expect(setupOf(draft)).toMatchObject({ seats: [{ name: 'Ben' }], you: null });
  });
  test('is the last person when they have no name, because the page calls them "You"', () => {
    const two = addPlayer(FIRST, 'person');
    const one = removePlayer(two, 0);
    expect(shownNames(one)).toEqual(['Dot', 'You']);
    expect(setupOf(one).you).toBe(1);
    // Also when more people left after "you".
    const three = removePlayer(addPlayer(two, 'person'), 0);
    expect(setupOf(three).you).toBeNull();
    expect(setupOf(removePlayer(three, 2)).you).toBe(1);
  });
  test('stays nobody when someone chose that, also with one person without a name', () => {
    const nobody = chooseYou(addPlayer(FIRST, 'person'), null);
    expect(setupOf(removePlayer(nobody, 0)).you).toBeNull();
    const again = chooseYou(removePlayer(addPlayer(addPlayer(FIRST, 'person'), 'person'), 0), null);
    expect(setupOf(removePlayer(again, 2)).you).toBeNull();
  });
  test('stays nobody, whoever comes or goes', () => {
    const nobody = { ...people('Anna', 'Ben'), you: null };
    const draft = removePlayer(addPlayer(moveUp(nobody, 1), 'person'), 0);
    expect(setupOf(draft).you).toBeNull();
  });
  test.each([0, 1])('is never somebody new with the place of who left: %i', (you) => {
    const draft = addPlayer(removePlayer({ ...people('Anna', 'Ben'), you }, you), 'person');
    expect(setupOf(draft).you).toBeNull();
    expect(new Set(draft.players.map(({ key }) => key)).size).toBe(2);
  });
});

describe('bots', () => {
  test('are called a bot, whatever their name is', () => {
    const draft = changePlayer(FIRST, 1, { name: 'Anna' });
    expect(calledNames(draft)).toEqual(['You', 'Bot Anna']);
  });
  test('a new one has a free name and the level of the last one', () => {
    let draft = changePlayer(FIRST, 1, { level: 'hard', name: 'Pip' });
    draft = addPlayer(addPlayer(draft, 'bot'), 'bot');
    expect(setupOf(draft).seats.slice(1)).toEqual([
      { kind: 'bot', name: 'Pip', level: 'hard' },
      { kind: 'bot', name: 'Dot', level: 'hard' },
      { kind: 'bot', name: 'Bolt', level: 'hard' },
    ]);
  });
  test('one without a name, or called "You", gets a name of its own', () => {
    for (const name of ['', 'You', 'Player 1']) {
      const draft = changePlayer(FIRST, 1, { name });
      expect(shownNames(draft)).toEqual(['You', 'Dot']);
    }
  });
});

describe('names', () => {
  test('without one, you are "You" alone and "Player 2" among others', () => {
    const draft = addPlayer(FIRST, 'person');
    expect(shownNames(draft)).toEqual(['Player 1', 'Dot', 'Player 2']);
    expect(shownNames(moveUp(draft, 2))).toEqual(['Player 1', 'Player 2', 'Dot']);
  });
  test('the ones that we gave are not kept as if someone typed them', () => {
    for (const draft of [FIRST, people('', ''), moveUp(people('', 'Ben', ''), 2)]) {
      const next = draftOf(setupOf(draft));
      expect(next.players.map(({ name }) => name)).toEqual(draft.players.map(({ name }) => name));
    }
    expect(people('You', 'Player 4').players.map(({ name }) => name)).toEqual(['', '']);
  });
  test('the same one twice gets a number, also in capitals and for a bot', () => {
    expect(typed('Anna', 'anna', 'ANNA')).toEqual(['Anna', 'anna 2', 'ANNA 3']);
    expect(shownNames(changePlayer(FIRST, 0, { name: 'Dot' }))).toEqual(['Dot', 'Dot 2']);
  });
  test('the only person is called what was typed, or else "You"', () => {
    const named = changePlayer(FIRST, 0, { name: 'Anna' });
    expect(shownNames(named)).toEqual(['Anna', 'Dot']);
    expect(shownNames(changePlayer(named, 0, { name: ' ' }))).toEqual(['You', 'Dot']);
  });
  test('a number that someone typed is not given to another', () => {
    expect(typed('Anna', 'Anna', 'Anna 2')).toEqual(['Anna', 'Anna 3', 'Anna 2']);
  });
  test('long ones are cut, and still differ', () => {
    const names = typed('Maximilian the first', 'Maximilian the second', 'Maximilian the third');
    expect(names).toEqual(['Maximilian t', 'Maximilian 2', 'Maximilian 3']);
  });
  test('spaces around and between are tidied up, and only spaces are no name', () => {
    expect(cleanName('  Anna \t  B ')).toBe('Anna B');
    expect(cleanName(' \u200b ')).toBe('');
  });
  test('a letter that is made of several characters stays whole', () => {
    const family = '👩‍👩‍👧';
    expect(cleanName(family.repeat(20))).toBe(family.repeat(12));
  });
});
