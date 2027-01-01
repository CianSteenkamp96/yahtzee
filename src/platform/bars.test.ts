import { expect, test, vi } from 'vitest';

const calls: unknown[] = [];
const device = { isAndroid: true };
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => device.isAndroid },
  SystemBarsStyle: { Light: 'for light', Dark: 'for dark' },
  SystemBars: { setStyle: ({ style }: { style: string }) => calls.push(style) },
  registerPlugin: () => ({ paint: ({ colour }: { colour: string }) => calls.push(colour) }),
}));
const { matchBars } = await import('./bars.ts');

const after = (ink: string, behind: string) => {
  calls.length = 0;
  matchBars({ ink, behind });
  return [...calls];
};

test('dark text gets dark icons next to it, and light text light ones', () => {
  expect(after('#141414', '#ffffff')).toEqual(['for light', '#ffffff']);
  expect(after('#ffeae2', '#46101f')).toEqual(['for dark', '#46101f']);
});

test('a browser has no bars of ours', () => {
  device.isAndroid = false;
  expect(after('#141414', '#ffffff')).toEqual([]);
});
