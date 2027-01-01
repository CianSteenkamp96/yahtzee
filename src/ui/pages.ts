/** Which page shows, and one line of history for the browser, the Android button and our own arrow. */

/** Where a game starts from and ends at. Each has a fixed place in the history. */
type Main = 'start' | 'setup' | 'game';
/** Pages that open on top of any other, and go back to it. */
type Extra = 'settings' | 'guide' | 'about' | 'statistics';
export type DialogId = 'menu' | 'cards' | 'end-game';

/** A new object after every change. So whoever waited for an answer can see if someone went on. */
export type Place = {
  readonly page: Main | Extra;
  /** On top of the page. */
  readonly dialog: DialogId | null;
  /** How many steps back the start is. */
  readonly depth: number;
};

const MAINS = { start: 0, setup: 1, game: 1 } as const satisfies Record<Main, number>;
const PAGES: readonly unknown[] = [
  ...Object.keys(MAINS),
  'settings',
  'guide',
  'about',
  'statistics',
];
const START: Place = { page: 'start', dialog: null, depth: 0 };

type Browser = {
  readonly history: Pick<History, 'state' | 'length' | 'pushState' | 'replaceState' | 'go'>;
  addEventListener(type: 'popstate', listener: () => void): void;
};

export type Pages = ReturnType<typeof pagesOn>;

export function pagesOn({ history, addEventListener }: Browser) {
  const listeners = new Set<(place: Place) => void>();
  /** Going back takes a moment. Until then nothing else may move, or we would leave the app. */
  let isMoving = false;
  /** What takes the place of the step where we arrive. */
  let replacement: Place | null = null;

  function back(steps: number) {
    isMoving = true;
    history.go(-steps);
  }

  const written = read(history);
  let place: Place = written ?? START;
  if (!written) history.replaceState(START, '');
  if (place.dialog) {
    // A dialog belongs to a moment that is over.
    place = { ...place, dialog: null, depth: place.depth - 1 };
    back(1);
  }

  function show(next: Place) {
    const { page, dialog, depth } = place;
    if (next.page === page && next.dialog === dialog && next.depth === depth) return;
    place = next;
    for (const listener of listeners) listener(place);
  }

  function replace(next: Place) {
    history.replaceState(next, '');
    show(next);
  }

  /** On top of what shows now, or in the place of a dialog. */
  function add(page: Place['page'], dialog: Place['dialog']) {
    if (isMoving || (page === place.page && dialog === place.dialog)) return;
    if (place.dialog) return replace({ page, dialog, depth: place.depth });
    const next = { page, dialog, depth: place.depth + 1 };
    history.pushState(next, '');
    show(next);
  }

  addEventListener('popstate', () => {
    isMoving = false;
    const next = read(history) ?? START;
    if (replacement) {
      const wanted = replacement;
      replacement = null;
      return replace(wanted);
    }
    // Forward, to a dialog that was closed.
    if (next.dialog) return back(1);
    show(next);
  });

  return {
    get place() {
      return place;
    },
    subscribe(listener: (place: Place) => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    open: (page: Extra) => add(page, null),
    openDialog: (dialog: DialogId) => add(place.page, dialog),
    back() {
      if (!isMoving && place.depth > 0) back(1);
    },
    /** To the start, to its next step, or from one of those to the other. */
    enter(page: Main) {
      if (isMoving) return;
      const next: Place = { page, dialog: null, depth: MAINS[page] };
      const steps = place.depth - next.depth;
      if (steps < 0) return add(page, null);
      if (steps === 0) return replace(next);
      replacement = next;
      back(steps);
    },
  };
}

/** `null` for what we did not write, or cannot go back from. */
function read({ state, length }: Browser['history']): Place | null {
  if (typeof state !== 'object' || state === null) return null;
  const { page, dialog, depth } = state as Partial<Record<keyof Place, unknown>>;
  if (!PAGES.includes(page) || !Number.isInteger(depth)) return null;
  const steps = depth as number;
  const isMain = Object.hasOwn(MAINS, page as string);
  const least = (isMain ? MAINS[page as Main] : 1) + (dialog ? 1 : 0);
  if (steps < least || steps >= length || (page === 'start' && steps !== least)) return null;
  return { page: page as Place['page'], dialog: (dialog as Place['dialog']) ?? null, depth: steps };
}
