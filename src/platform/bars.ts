import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';

/** The bars of Android with the time and the buttons. The page is behind them. */

/** In `ScreenPlugin.java`. */
const screen = registerPlugin<{ paint(options: { colour: string }): Promise<void> }>('Screen');

/** If a colour such as `#f43f18` is a dark one. */
export function isDark(colour: string): boolean {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) =>
    Number.parseInt(colour.slice(at, at + 2), 16),
  );
  return 0.299 * red + 0.587 * green + 0.114 * blue < 128;
}

/**
 * Makes the icons in the bars dark or light, as the text of the page is. An older WebView keeps the page out of
 * the bars. Then `behind` is their colour.
 */
export function matchBars({ ink, behind }: { ink: string; behind: string }): void {
  if (!Capacitor.isNativePlatform()) return;
  void SystemBars.setStyle({ style: isDark(ink) ? SystemBarsStyle.Light : SystemBarsStyle.Dark });
  void screen.paint({ colour: behind });
}
