import { registerPlugin } from '@capacitor/core';

/** What `ScreenPlugin.java` can do. */
export const androidScreen = registerPlugin<{
  stayOn(options: { on: boolean }): Promise<void>;
  /** The colour where the page is not, such as `#f43f18`. */
  paint(options: { colour: string }): Promise<void>;
}>('Screen');
