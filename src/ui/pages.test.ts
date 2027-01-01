import { describe, expect, test } from 'vitest';
import type { Pages } from './pages.ts';
import { pagesOn } from './pages.ts';

/** A browser with one tab. Going back takes until `arrive`, as in a real one. */
function browser(before: unknown[] = [null]) {
  let steps = before;
  let now = steps.length - 1;
  let moves: number[] = [];
  let listener = () => {};
  const history = {
    get state() {
      return structuredClone(steps[now]);
    },
    get length() {
      return steps.length;
    },
    pushState(state: unknown) {
      steps = [...steps.slice(0, now + 1), state];
      now++;
    },
    replaceState(state: unknown) {
      steps = steps.with(now, state);
    },
    go: (by: number) => void moves.push(by),
  };
  const arrive = () => {
    while (moves.length > 0) {
      const [by = 0, ...rest] = moves;
      moves = rest;
      if (now + by < 0) throw new Error('This leaves the app');
      now = Math.min(now + by, steps.length - 1);
      listener();
    }
  };
  /** What the buttons of the browser do. */
  const press = (by: number) => {
    history.go(by);
    arrive();
  };
  const load = () =>
    pagesOn({
      history,
      addEventListener(_, then) {
        listener = then;
      },
    });
  return { load, arrive, press, steps: () => steps };
}
type Browser = ReturnType<typeof browser>;

const at = ({ place }: Pages) => `${place.page}${place.dialog ? ` ${place.dialog}` : ''}`;

describe('back goes', () => {
  const ways: [string, (pages: Pages, tab: Browser) => void, string][] = [
    ['from setup to the start', (pages) => pages.enter('setup'), 'start'],
    ['from a game to the start', (pages) => pages.enter('game'), 'start'],
    [
      'from a game to the start, also when setup came before it',
      (pages) => {
        pages.enter('setup');
        pages.enter('game');
      },
      'start',
    ],
    [
      'from setup to the start, also when it came after the end of a game',
      (pages) => {
        pages.enter('game');
        pages.enter('setup');
      },
      'start',
    ],
    [
      'from the menu to the game',
      (pages) => {
        pages.enter('game');
        pages.openDialog('menu');
      },
      'game',
    ],
    [
      'from all scorecards to the game, not to the menu',
      (pages) => {
        pages.enter('game');
        pages.openDialog('menu');
        pages.openDialog('cards');
      },
      'game',
    ],
    [
      'from settings to the game, not to the menu',
      (pages) => {
        pages.enter('game');
        pages.openDialog('menu');
        pages.open('settings');
      },
      'game',
    ],
    ['from the guide to the start', (pages) => pages.open('guide'), 'start'],
    [
      'from statistics to the end of the game',
      (pages) => {
        pages.enter('game');
        pages.open('statistics');
      },
      'game',
    ],
    [
      'to the start from a setup that came after statistics and a game',
      (pages, tab) => {
        pages.enter('game');
        pages.open('statistics');
        pages.enter('setup');
        tab.arrive();
        expect(at(pages)).toBe('setup');
      },
      'start',
    ],
    [
      'from about to settings',
      (pages) => {
        pages.open('settings');
        pages.open('about');
      },
      'settings',
    ],
    [
      'from the question about ending a game to the page below it',
      (pages) => {
        pages.enter('setup');
        pages.openDialog('end-game');
      },
      'setup',
    ],
    [
      'to the start after a game was ended from setup',
      (pages, tab) => {
        pages.enter('setup');
        pages.openDialog('end-game');
        pages.enter('game');
        tab.arrive();
        expect(at(pages)).toBe('game');
      },
      'start',
    ],
  ];
  test.each(ways)('%s', (_, go, expected) => {
    for (const how of ['arrow', 'browser']) {
      const tab = browser();
      const pages = tab.load();
      go(pages, tab);
      if (how === 'arrow') pages.back();
      else tab.press(-1);
      tab.arrive();
      expect(at(pages)).toBe(expected);
    }
  });
});

test('the start can be reached from everywhere', () => {
  const tab = browser();
  const pages = tab.load();
  pages.enter('game');
  pages.openDialog('menu');
  pages.enter('start');
  tab.arrive();
  expect(pages.place).toEqual({ page: 'start', dialog: null, depth: 0 });
});

test('two quick taps on the arrow go back once', () => {
  const tab = browser();
  const pages = tab.load();
  pages.open('settings');
  pages.open('about');
  pages.back();
  pages.back();
  tab.arrive();
  expect(at(pages)).toBe('settings');
});

test('at the start the arrow does nothing, so only the browser leaves the app', () => {
  const tab = browser([null, null]);
  tab.load().back();
  tab.arrive();
});

test('two quick taps on a button open one page', () => {
  const tab = browser();
  const pages = tab.load();
  pages.open('settings');
  pages.open('settings');
  expect(tab.steps()).toHaveLength(2);
});

test('forward shows a page again, but never a dialog', () => {
  const tab = browser();
  const pages = tab.load();
  pages.enter('game');
  pages.openDialog('menu');
  tab.press(-1);
  tab.press(1);
  expect(at(pages)).toBe('game');
  tab.press(-1);
  expect(at(pages)).toBe('start');
  tab.press(1);
  expect(at(pages)).toBe('game');
});

test('a reload stays on the page that took the place of another', () => {
  const tab = browser();
  const before = tab.load();
  before.enter('setup');
  before.enter('game');
  expect(at(tab.load())).toBe('game');
});

test('a reload stays on the page, and closes a dialog', () => {
  const tab = browser();
  const before = tab.load();
  before.enter('setup');
  before.openDialog('end-game');
  const pages = tab.load();
  expect(at(pages)).toBe('setup');
  tab.arrive();
  expect(at(pages)).toBe('setup');
  pages.back();
  tab.arrive();
  expect(at(pages)).toBe('start');
});

test.each([
  ['nothing', null],
  ['a text', 'game'],
  ['an unknown page', { page: 'shop', dialog: null, depth: 1 }],
  ['a page from every object', { page: 'toString', dialog: null, depth: 1 }],
  ['a depth that is no number', { page: 'settings', dialog: null, depth: '1' }],
  ['more steps than the browser has', { page: 'settings', dialog: null, depth: 3 }],
  ['a start with steps before it', { page: 'start', dialog: null, depth: 1 }],
  ['a page that cannot be the first', { page: 'game', dialog: null, depth: 0 }],
])('a history with %s is the start', (_, state) => {
  const pages = browser([null, state]).load();
  expect(pages.place).toEqual({ page: 'start', dialog: null, depth: 0 });
});

test('whoever listens gets each change once, and a new place', () => {
  const tab = browser();
  const pages = tab.load();
  const seen: unknown[] = [];
  const stop = pages.subscribe((place) => seen.push(place.page));
  const first = pages.place;
  pages.enter('game');
  pages.enter('game');
  tab.press(-1);
  expect(seen).toEqual(['game', 'start']);
  expect(pages.place).not.toBe(first);
  stop();
  pages.enter('game');
  expect(seen).toHaveLength(2);
});

test('what opens from a dialog takes its place', () => {
  const tab = browser();
  const pages = tab.load();
  pages.enter('game');
  pages.openDialog('menu');
  const before = tab.steps().length;
  pages.open('settings');
  expect(at(pages)).toBe('settings');
  expect(tab.steps()).toHaveLength(before);
});

test('a tap while the browser still goes back does nothing', () => {
  const tab = browser();
  const pages = tab.load();
  pages.enter('game');
  pages.back();
  pages.open('settings');
  pages.openDialog('menu');
  // This would go one more step back, and leave the app.
  pages.enter('start');
  tab.arrive();
  expect(at(pages)).toBe('start');
  expect(pages.place.depth).toBe(0);
});
