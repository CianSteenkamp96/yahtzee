import { expect, test } from 'vitest';
import { partsIn, visibleIn } from './phone.ts';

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
