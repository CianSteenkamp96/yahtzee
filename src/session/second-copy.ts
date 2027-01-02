import type { Clock } from './pace.ts';
import { askStore, inTime } from './pace.ts';
import { readSavedGame } from './saved-game.ts';
import type { Store } from './store.ts';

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

/** How many come back at once, so that a game that is on can save in between. */
const BACK_AT_ONCE = 100;
/** Each file waits for the disk, and on a slow phone that must not take as long as a copy that hangs. */
const COPIED_AT_ONCE = 20;
/** The name of a file. The same rule is in `GameFiles.java`. */
const NAME = /^[0-9A-Za-z-]{1,64}$/;

const idOf = (data: unknown): string | null => {
  const id = (data as { id?: unknown } | null)?.id;
  return typeof id === 'string' && NAME.test(id) ? id : null;
};

/**
 * The game in a file, if it may come back: a finished one, or one of a newer version that we cannot judge. Under another name
 * than its own it could count twice.
 */
function gameIn(name: string, text: string | null | undefined): { readonly id: string } | null {
  try {
    const data: unknown = JSON.parse(text ?? '');
    const read = readSavedGame(data);
    const isGood = read.ok ? read.game.finishedAt !== null : read.reason === 'newer';
    return isGood && idOf(data) === name ? (data as { id: string }) : null;
  } catch {
    return null;
  }
}

/** Every finished game gets one, also when this version cannot read it. A later one may. */
function fileOf(data: unknown): CopiedGame | null {
  try {
    const name = idOf(data);
    return name ? { name, text: JSON.stringify(data) } : null;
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
      askStore(clock, (signal) => store.finishedIds(signal)),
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
      const texts = await askCopy(copy.read(left.slice(0, BACK_AT_ONCE)));
      if (texts === 'silent') return false;
      // Without an answer about these, go on with the others.
      const answered = texts === 'refused' ? BACK_AT_ONCE : texts.value.length;
      if (texts === 'refused') isWhole = false;
      if (answered === 0) return false;
      const games = (texts === 'refused' ? [] : texts.value).flatMap(
        (text, index) => gameIn(left[index] ?? '', text) ?? [],
      );
      left = left.slice(answered);
      if (games.length === 0) continue;
      const added = await askStore(clock, (signal) => store.addFinished(games, signal));
      // The storage is full or broken, so the next ones would fail too.
      if (!added.ok) return false;
      isWhole &&= added.value;
    }
    return isWhole;
  }

  async function copyAll(ids: readonly string[]): Promise<boolean> {
    let isWhole = true;
    let failures = 0;
    // One part that fails may be to blame itself. After two in a row it is no use to ask more now.
    for (let from = 0; from < ids.length && failures < 2; from += COPIED_AT_ONCE) {
      const failed = await copySome(ids.slice(from, from + COPIED_AT_ONCE));
      failures = failed ? 0 : failures + 1;
      if (!failed || failed.length > 0) isWhole = false;
    }
    return isWhole;
  }

  /** Gives the ones that could not be written, or `null` when there is no answer. */
  async function copySome(ids: readonly string[]): Promise<readonly string[] | null> {
    const stored = await askStore(clock, (signal) => store.finishedOf(ids, signal));
    if (!stored.ok) return null;
    const games = stored.value.flatMap((data) => fileOf(data) ?? []);
    if (games.length === 0) return [];
    const failed = await askCopy(copy.add(games));
    return typeof failed === 'string' ? null : failed.value;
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
