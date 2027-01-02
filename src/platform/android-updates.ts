import type { PluginListenerHandle } from '@capacitor/core';
import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * New versions of the Android app. Java finds them, checks them and decides which one runs, because it also works
 * when this page does not. See decision 0015. The browser has `updates.ts`.
 */

/** What `UpdatesPlugin.java` says. Never change a word: a page can run on a newer Android side. */
export type Update = {
  /** A version that can be used now, such as `2.1.0`. */
  readonly next: string | null;
  /** If Android has to install it. Otherwise it only needs a restart. */
  readonly isApk: boolean;
  /** If Android lets this app install something. */
  readonly mayInstall: boolean;
  readonly isSearching: boolean;
  /** How the last search went, or the last try to install. */
  readonly result: UpdateResult | null;
  /** A version that did not start here. */
  readonly failed: string | null;
  /** If that was just now. */
  readonly hasGoneBack: boolean;
  /** If the phone is so full that Android may delete things. */
  readonly isAlmostFull: boolean;
};
export type UpdateResult =
  | 'newest'
  | 'connection'
  | 'refused'
  /** There is no room for the new version. */
  | 'full'
  /** The new version needs a newer Android. */
  | 'old-android'
  /** Someone said no to Android. */
  | 'declined'
  /** Android did not want it. */
  | 'not-installed';

export type AppUpdates = {
  /** Tells what there is, now and at every change. Gives a way to stop. */
  watch(tell: (update: Update) => void): () => void;
  search(): void;
  /** Starts the app again with the new version, or lets Android ask. Save everything first. */
  useNext(): void;
  /** Opens the place where Android asks if this app may install its own updates. */
  askPermission(): void;
  /** The page is there, and this is what the storage said. Without it, an older version comes back. */
  report(version: string, storage: string): void;
};

type Plugin = {
  status(): Promise<Update>;
  search(): Promise<void>;
  useNext(): Promise<void>;
  askPermission(): Promise<void>;
  report(options: { version: string; storage: string }): Promise<void>;
  addListener(event: 'change', tell: (update: Update) => void): Promise<PluginListenerHandle>;
};

/** `null` in a browser. */
export function updatesOfThisApp(): AppUpdates | null {
  if (!Capacitor.isNativePlatform()) return null;
  const plugin = registerPlugin<Plugin>('Updates');
  /** An older Android side may not know a word. Then the app works as it did. */
  const ask = (answer: Promise<unknown>) => void answer.catch(() => {});
  return {
    watch(tell) {
      const listener = plugin.addListener('change', tell);
      ask(listener);
      ask(plugin.status().then(tell));
      return () => ask(listener.then((handle) => handle.remove()));
    },
    search: () => ask(plugin.search()),
    useNext: () => ask(plugin.useNext()),
    askPermission: () => ask(plugin.askPermission()),
    report: (version, storage) => ask(plugin.report({ version, storage })),
  };
}
