import type { Clock } from './pace.ts';
import { inTime, withPatience } from './pace.ts';
import { readSavedGame } from './saved-game.ts';
import type { Store, Stored } from './store.ts';

/**
 * Keeps finished games in two places: the storage, and files that the Android app keeps outside its web view.
 * What one of them misses comes from the other. See decision 0017.
 */

/** Only keeps text, each under the `id` of its game. `src/platform/` makes it. Everything here may fail. */
export type GameCopy = {
  names(): Promise<readonly string[]>;
  /** In the same order, and `null` for one that cannot be read. It may give fewer than asked, but at least one. */
  read(names: readonly string[]): Promise<readonly (string | null)[]>;
  /** Never replaces one that is there. Gives the names that it could not write, and the others are safe. */
  add(games: readonly CopiedGame[]): Promise<readonly string[]>;
};
type CopiedGame = { readonly name: string; readonly text: string };

export type SecondCopy = {
  /** Something changed, such as a game that ended. */
  again(): void;
  /** Ends when what the storage missed is back, or when that does not work now. Starts only if it has to. */
  returned(): Promise<void>;
};

/** What Java and the storage get at once, so that a game that is on can save in between. */
const PART = 100;
/** The name of a file. The same rule is in `GameFiles.java`. */
const NAME = /^[0-9A-Za-z-]{1,64}$/;

/** If this belongs in both places: a finished game, or one of a newer version that we cannot judge. */
function isWorthKeeping(data: unknown): data is { readonly id: string } {
  const read = readSavedGame(data);
  if (read.ok) return read.game.finishedAt !== null && NAME.test(read.game.id);
  const id = (data as { id?: unknown } | null)?.id;
  return read.reason === 'newer' && typeof id === 'string' && NAME.test(id);
}

/** The game in a file, or `null`. Under another name than its own it could count twice. */
function gameIn(name: string, text: string | null | undefined): { readonly id: string } | null {
  try {
    const data: unknown = JSON.parse(text ?? '');
    return isWorthKeeping(data) && data.id === name ? data : null;
  } catch {
    return null;
  }
}

/** The other way around. */
function fileOf(data: unknown): CopiedGame | null {
  try {
    return isWorthKeeping(data) ? { name: data.id, text: JSON.stringify(data) } : null;
  } catch {
    // A newer version can save what does not fit in text. It knows how to copy that.
    return null;
  }
}

export function keepSecondCopy(copy: GameCopy, store: Store, clock: Clock): SecondCopy {
  /** While it is being done. Ends when the games that the storage missed are back. */
  let returning: Promise<void> | null = null;
  let isAskedAgain = false;
  /** If both had everything after the last time. */
  let isDone = false;

  const ask = <T>(work: (signal: AbortSignal) => Promise<Stored<T>>): Promise<Stored<T>> =>
    inTime(clock, withPatience(clock, work), { ok: false, reason: 'failed' });
  /** `refused`: another question may work. `silent`: no use to ask more now. */
  const askCopy = <T>(answer: Promise<T>) =>
    inTime<Answer<T>>(
      clock,
      answer.then(
        (value) => ({ value }),
        () => 'refused' as const,
      ),
      'silent',
    );

  function start(): Promise<void> {
    isAskedAgain = false;
    const lists = compare();
    const isBack = lists
      .then((found) => found !== null && bringBack(found.onlyCopied))
      .catch(() => false);
    returning = isBack.then(() => {});
    void finish(lists, isBack);
    return returning;
  }

  /** The other direction, also when the first one failed. */
  async function finish(lists: ReturnType<typeof compare>, isBack: Promise<boolean>) {
    const isCopied = isBack
      .then(() => lists)
      .then((found) => found !== null && copyAll(found.onlyStored))
      .catch(() => false);
    const both = await Promise.all([isBack, isCopied]);
    isDone = both.every(Boolean) && !isAskedAgain;
    returning = null;
    if (isAskedAgain) start();
  }

  async function compare() {
    const [stored, copied] = await Promise.all([
      ask((signal) => store.finishedIds(signal)),
      askCopy(copy.names()),
    ]);
    // Without both lists nobody knows what is missing.
    if (!stored.ok || typeof copied === 'string') return null;
    return {
      onlyCopied: without(copied.value, stored.value),
      onlyStored: without(stored.value, copied.value),
    };
  }

  /** `false` if some could not be added now. What cannot be read stays in its file, and does not count. */
  async function bringBack(names: readonly string[]): Promise<boolean> {
    let isWhole = true;
    let left = names;
    while (left.length > 0) {
      const texts = await askCopy(copy.read(left.slice(0, PART)));
      if (texts === 'silent') return false;
      // Without an answer about these, go on with the others.
      const answered = texts === 'refused' ? PART : texts.value.length;
      if (texts === 'refused') isWhole = false;
      if (answered === 0) return false;
      const games = (texts === 'refused' ? [] : texts.value).flatMap(
        (text, index) => gameIn(left[index] ?? '', text) ?? [],
      );
      left = left.slice(answered);
      if (games.length === 0) continue;
      const added = await ask((signal) => store.addFinished(games, signal));
      // The storage is full or broken, so the next ones would fail too.
      if (!added.ok) return false;
      isWhole &&= added.value;
    }
    return isWhole;
  }

  async function copyAll(ids: readonly string[]): Promise<boolean> {
    let isWhole = true;
    for (let from = 0; from < ids.length; from += PART) {
      const part = ids.slice(from, from + PART);
      const stored = await ask((signal) => store.finishedOf(part, signal));
      if (!stored.ok) return false;
      const games = stored.value.flatMap((data) => fileOf(data) ?? []);
      if (games.length === 0) continue;
      const failed = await askCopy(copy.add(games));
      if (failed === 'silent') return false;
      if (failed === 'refused' || failed.value.length > 0) isWhole = false;
    }
    return isWhole;
  }

  return {
    again() {
      isDone = false;
      if (returning) isAskedAgain = true;
      else start();
    },
    returned: () => (isDone ? Promise.resolve() : (returning ?? start())),
  };
}

type Answer<T> = { readonly value: T } | 'refused' | 'silent';

function without(ids: readonly string[], others: readonly string[]): readonly string[] {
  const there = new Set(others);
  return ids.filter((id) => !there.has(id));
}
