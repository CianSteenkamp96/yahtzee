import { expect, test, vi } from 'vitest';
import { type Part, partsIn, tapAway, visibleIn } from './phone.ts';

const node = (text: string, bounds: string) =>
  `<node text="${text}" checkable="false" bounds="${bounds}" />`;
const namesIn = (...nodes: string[]) =>
  visibleIn(partsIn(`<hierarchy>${nodes.join('')}</hierarchy>`)).map(({ text }) => text);

test('a part is where its middle is', () => {
  expect(partsIn(node('Roll', '[40,2000][1040,2200]'))).toEqual([
    { text: 'Roll', isSwitch: false, x: 540, y: 2100 },
  ]);
});

test('what is further down the page has no place, and is not visible', () => {
  expect(namesIn(node('Settings', '[40,100][240,200]'), node('About', '[0,0][0,0]'))).toEqual([
    'Settings',
  ]);
});

test('what is half behind the buttons of Android is not visible, because a tap there can be one on Home', () => {
  const about = (middle: number) => node('About', `[40,${middle - 60}][1040,${middle + 60}]`);
  expect(namesIn(about(2273))).toEqual(['About']);
  expect(namesIn(about(2274))).toEqual([]);
  expect(namesIn(about(2290))).toEqual([]);
});

/** A phone that shows these screens one after the other, and then the last one. It counts the taps. */
function phoneWith(...screens: string[][]) {
  const at: number[] = [];
  let looks = 0;
  const look = () => {
    const screen = screens[Math.min(looks++, screens.length - 1)] ?? [];
    return screen.map((text): Part => ({ text, isSwitch: false, x: 540, y: 900 }));
  };
  return { at, phone: { look, tapOn: () => void at.push(looks), wait: async () => {} } };
}
const START = ['Play', 'Players and bots Add or change You, Bot Dot (medium)', 'Statistics'];
const GAME = ['You', 'Roll'];
const times = (count: number, screen: string[]) => Array.from({ length: count }, () => screen);

test('a tap that worked is never done again, also when the next page comes late', async () => {
  for (const late of [1, 2, 5]) {
    const { at, phone } = phoneWith(...times(late, START), GAME);
    await tapAway(/^Play\b/, phone);
    expect(at).toEqual([1]);
  }
});

test('a tap that did nothing is done again, after the same page was there for a while, and it says so', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const { at, phone } = phoneWith(...times(12, START), GAME);
  await tapAway(/^Play\b/, phone);
  expect(at).toHaveLength(2);
  expect(at[1]).toBeGreaterThan(5);
  expect(log.mock.calls.join()).toMatch(/taps again/);
  log.mockRestore();
});

test('a screen that cannot be read says nothing: no second tap, and not that the page is gone', async () => {
  for (const unread of [[], ['', ' ']]) {
    const { at, phone } = phoneWith(START, ...times(20, unread), GAME);
    await tapAway(/^Play\b/, phone);
    expect(at).toEqual([1]);
    const never = phoneWith(START, unread);
    await expect(tapAway(/^Play\b/, never.phone)).rejects.toThrow('Nothing happened');
    expect(never.at).toEqual([1]);
    const lost = phoneWith(START, ...times(3, unread), ...times(11, START), GAME);
    await tapAway(/^Play\b/, lost.phone);
    expect(lost.at).toHaveLength(2);
  }
});

test('when no tap works, it says so', async () => {
  const { at, phone } = phoneWith(START);
  await expect(tapAway(/^Play\b/, phone)).rejects.toThrow('Nothing happened');
  expect(at).toHaveLength(3);
});
