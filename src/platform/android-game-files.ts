import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Files of the Android app with finished games, outside the web view. `GameFiles.java` only reads and writes them, and
 * `src/session/` decides what goes in and comes back. See decision 0017.
 */

/** What `GameFilesPlugin.java` knows. Never change a word: a page can run on a newer Android side. */
type Plugin = {
  names(): Promise<{ readonly names: readonly string[] }>;
  read(options: {
    names: readonly string[];
  }): Promise<{ readonly texts: readonly (string | null)[] }>;
  add(options: {
    games: readonly { readonly name: string; readonly text: string }[];
  }): Promise<{ readonly failed: readonly string[] }>;
};

/** `null` in a browser. Every question fails on an Android side that does not know it. */
export function gameFilesOfThisApp() {
  if (!Capacitor.isNativePlatform()) return null;
  const plugin = registerPlugin<Plugin>('GameFiles');
  return {
    names: async () => (await plugin.names()).names,
    read: async (names: readonly string[]) => (await plugin.read({ names })).texts,
    add: async (games: Parameters<Plugin['add']>[0]['games']) =>
      (await plugin.add({ games })).failed,
  };
}
