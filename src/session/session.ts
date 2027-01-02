import { chooseAction } from '../bots/index.ts';
import type { Action, GameState, Refusal, RollDie } from '../game/index.ts';
import { play } from '../game/index.ts';
import type { Clock } from './pace.ts';
import { botWait, HURRY, pauseAfter, rollTime, TRY_AGAIN, withPatience } from './pace.ts';
import type { SavedGame, Seat } from './saved-game.ts';
import { withAction } from './saved-game.ts';
import type { Change, Current, Store } from './store.ts';

/** An action that was done. All that it changed follows from the game before and after it. */
export type Step = {
  readonly seat: number;
  readonly action: Action;
  readonly before: GameState;
  readonly after: GameState;
};

/** What a screen may know now. A new object after every change. */
export type View = {
  readonly id: string;
  readonly seats: readonly Seat[];
  readonly you: number | null;
  readonly state: GameState;
  /** From asking for a roll until the dice lie still. */
  readonly rolling: boolean;
  /** How long the last roll that shows rolls, in milliseconds. */
  readonly rollMs: number;
  /** Whose score is being shown, in the pause after it. Also after the last score of the game. */
  readonly scoredBy: number | null;
  /** If a person on this device can do something now. */
  readonly canAct: boolean;
  /** If the bots hurry, until it is a person's turn. */
  readonly hurrying: boolean;
  /**
   * `no-storage`: the last step cannot be saved. The game waits, and tries again by itself.
   * `elsewhere`: this game went on in another tab, or that tab started another game. Open it again.
   */
  readonly problem: 'no-storage' | 'elsewhere' | null;
};

/** Gets every step once, in order. `null` when something else in the view changed. */
export type Listener = (view: View, step: Step | null) => void;

export type ActResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: Refusal | 'not-now' };

/** A game that is being played. Online games get the same interface. */
export type Session = {
  readonly view: View;
  /** Gives a function to stop listening. Bots play only while someone listens, so nobody misses it. */
  subscribe(listener: Listener): () => void;
  /**
   * For the person whose turn it is. `ok` means that it will be done: a roll shows when it is saved.
   * `rollMs` is how long the dice should roll. It only says how this device shows a roll, so it is not
   * part of the action. Too short or too long a time becomes one that is allowed.
   */
  act(action: Action, how?: { readonly rollMs?: number }): ActResult;
  /** Lets the bots play on quickly until it is a person's turn. */
  hurry(): void;
  /** Tries now to save the step that could not be saved. */
  tryAgain(): void;
  /** Stops playing and telling. The game can be opened again. */
  close(): Promise<void>;
};

/** What only `games.ts` uses. */
export type OwnSession = Session & {
  /** Saves what is not saved yet. `false` if that does not work. */
  settle(): Promise<boolean>;
  /** Nobody can play, also no bot, until it is called with `false`. */
  freeze(isFrozen: boolean): void;
};

type Options = {
  readonly store: Store;
  readonly clock: Clock;
  readonly rollDie: RollDie;
  /** Tells the records of this session from those of another tab. */
  readonly token: string;
  /** Called each time that the end of a game is saved. */
  readonly onFinished?: () => void;
};

export function startSession(saved: SavedGame, options: Options): OwnSession {
  const { store, clock, rollDie, token, onFinished } = options;
  const listeners = new Set<Listener>();
  const events: [View, Step | null][] = [];
  let telling = false;

  /** What everybody may see. */
  let shown = saved;
  /** With the last action too. Ahead of `shown` while a roll or score waits to be saved. */
  let newest = saved;
  let stored = saved;
  /** The roll or score that is not shown yet. */
  let unseen: Step | null = null;
  let unseenRollMs = rollTime();
  let saving: Promise<void> | null = null;
  let problem: View['problem'] = null;

  let lastAction: Action['type'] | null = null;
  let lastSeat = 0;
  let lastRollMs = rollTime();
  let lastAt = clock.now();
  /** During the pause after an action. */
  let pausing = false;
  let hurrying = false;
  let closed = false;
  let frozen = false;
  let wait: { ms: number; until: number; then: () => void; stop: () => void } | null = null;
  let stopTrying = () => {};

  let view = look();

  function look(): View {
    const { id, seats, you, state } = shown;
    const isFree = !closed && !frozen && !problem && !unseen && !pausing;
    return {
      id,
      seats,
      you,
      state,
      rolling: !closed && (unseen?.action.type === 'roll' || (pausing && lastAction === 'roll')),
      rollMs: lastRollMs,
      scoredBy: !closed && pausing && lastAction === 'score' ? lastSeat : null,
      canAct: isFree && state.turn !== null && !botToPlay(),
      hurrying,
      // What another tab does is of no interest to a session that is closed.
      problem: closed && problem === 'elsewhere' ? null : problem,
    };
  }

  function botToPlay() {
    const seat = shown.state.turn && shown.seats[shown.state.turn.seat];
    return seat?.kind === 'bot' ? seat : null;
  }

  /** Events wait for each other, so a listener may act inside one without mixing up the order. */
  function tell(step: Step | null = null): void {
    view = look();
    events.push([view, step]);
    if (telling) return;
    telling = true;
    for (let event = events.shift(); event; event = events.shift()) {
      for (const listener of [...listeners]) {
        try {
          listener(...event);
        } catch (error) {
          // A mistake in a screen must not stop the game or its saving.
          reportError(error);
        }
      }
    }
    telling = false;
  }

  function perform(action: Action, rollMs?: number): ActResult {
    const before = shown.state;
    const result = play(before, action, rollDie);
    if (!result.ok) return result;
    const now = clock.now();
    newest = withAction(shown, action, result.state, { since: lastAt, now });
    lastAt = now;
    const step = { seat: before.turn?.seat ?? 0, action, before, after: result.state };
    if (action.type === 'hold') {
      show(step);
    } else {
      unseen = step;
      unseenRollMs = rollTime(rollMs);
      tell();
    }
    save();
    return { ok: true };
  }

  function show(step: Step): void {
    shown = newest;
    unseen = null;
    lastAction = step.action.type;
    lastSeat = step.seat;
    if (lastAction === 'roll') lastRollMs = unseenRollMs;
    pausing = pauseAfter(lastAction, lastRollMs) > 0;
    if (!botToPlay()) hurrying = false;
    goOn();
    tell(step);
  }

  /** Plans what happens by itself: the end of a pause, and then the next action of a bot. */
  function goOn(): void {
    wait?.stop();
    wait = null;
    if (closed || frozen || problem || unseen) return;
    const bot = botToPlay();
    if (pausing) {
      later(pauseAfter(lastAction ?? 'hold', lastRollMs), () => {
        pausing = false;
        goOn();
        tell();
      });
    } else if (bot && listeners.size > 0) {
      later(botWait(lastAction), () => {
        const result = perform(chooseAction(bot.level, shown.state));
        if (!result.ok)
          throw new Error(`The bot did something that is not allowed: ${result.reason}`);
      });
    }
  }

  function later(ms: number, then: () => void): void {
    const time = hurrying ? ms * HURRY : ms;
    wait = { ms, until: clock.now() + time, then, stop: clock.after(time, then) };
  }

  function save(): Promise<void> {
    if (stored === newest || problem === 'elsewhere') return Promise.resolve();
    saving ??= saveAll();
    return saving;
  }

  async function saveAll(): Promise<void> {
    stopTrying();
    while (stored !== newest) {
      const game = newest;
      const result = await withPatience(
        clock,
        (signal) => store.change((current) => changeTo(game, current), signal),
        () => stopFor('no-storage'),
      );
      if (!result.ok || !result.value) {
        saving = null;
        if (!result.ok) stopTrying = clock.after(TRY_AGAIN, save);
        stopFor(result.ok ? 'elsewhere' : 'no-storage');
        return;
      }
      stored = game;
      if (game.finishedAt !== null) onFinished?.();
      const wasWaiting = problem !== null;
      problem = null;
      if (unseen && game === newest) {
        show(unseen);
      } else if (wasWaiting) {
        goOn();
        tell();
      }
    }
    saving = null;
  }

  /** `null` if another tab went on with this game, or replaced it. */
  function changeTo(game: SavedGame, current: Current | null): Change | null {
    const there = current?.game as { id?: unknown; step?: unknown } | null | undefined;
    const isOurs =
      !current ||
      (there?.id === game.id && (current.savedBy === token || there.step === stored.step));
    if (!isOurs) return null;
    const change = { current: { game, savedBy: token } };
    return game.finishedAt === null ? change : { ...change, finished: game };
  }

  function stopFor(reason: 'no-storage' | 'elsewhere'): void {
    if (problem === reason) return;
    problem = reason;
    if (reason === 'elsewhere') unseen = null;
    goOn();
    tell();
  }

  async function settle(): Promise<boolean> {
    await save();
    return stored === newest || problem === 'elsewhere';
  }

  return {
    get view() {
      return view;
    },
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1 && !pausing) goOn();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && !pausing) goOn();
      };
    },
    act: (action, how) =>
      view.canAct ? perform(action, how?.rollMs) : { ok: false, reason: 'not-now' },
    hurry() {
      if (hurrying || closed || frozen || problem || !botToPlay()) return;
      hurrying = true;
      if (wait) {
        const { ms, until, then, stop } = wait;
        stop();
        // The clock of the device may have been changed since.
        later(Math.min(Math.max(until - clock.now(), 0), ms), then);
      }
      tell();
    },
    tryAgain() {
      if (problem === 'no-storage') save();
    },
    async close() {
      closed = true;
      goOn();
      tell();
      listeners.clear();
      await settle();
    },
    settle,
    freeze(isFrozen) {
      frozen = isFrozen;
      goOn();
      tell();
    },
  };
}
