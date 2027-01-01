import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Held } from '../../game/index.ts';
import { isYahtzee } from '../../game/index.ts';
import { onShake } from '../../platform/shaking.ts';
import type { Session, Step, View } from '../../session/index.ts';
import type { Ground, Hit, RollLength } from '../dice/index.ts';
import { rollMsOf, useThrow } from '../dice/index.ts';
import type { RowView } from './table.ts';
import { rollKey, tableOf, whyBlocked } from './table.ts';
import { type Score, saysStep, saysTurn, scoreIn } from './words.ts';

type Now = {
  readonly view: View;
  /** The last thing that happened since the game was opened. */
  readonly step: Step | null;
  readonly lastScore: Score | null;
  /** Goes up with every roll that shows, and never when one is only asked for. */
  readonly rolls: number;
  readonly selected: RowView['row'] | null;
  readonly note: string | null;
};

export type Options = {
  oneTap: boolean;
  onReopen: () => void;
  /** What people hear and feel of a throw. */
  feel: { start(hits: readonly Hit[], isByPerson: boolean, rollMs: number): void; stop(): void };
  /** How long the dice roll when a person throws. */
  rollLength: RollLength;
  /** What the dice of this roll land on. `roll` is the one of `Table`. */
  groundOf: (roll: string) => Ground;
  /** If shaking the phone rolls. */
  shake: boolean;
  /** If something lies over the game. */
  isCovered: boolean;
};

const CELEBRATION_MS = 1600;
/** A screen reader only reads what comes into a place that it already knows. */
const WELCOME_MS = 200;

const after = (now: Now, view: View, step: Step | null): Now =>
  step
    ? {
        view,
        step,
        lastScore: scoreIn(step) ?? now.lastScore,
        rolls: now.rolls + (step.action.type === 'roll' ? 1 : 0),
        selected: null,
        note: null,
      }
    : { ...now, view };

/** Plays a session: what shows now, what a screen reader says, and what a tap does. */
export function useGame(session: Session, options: Options) {
  const [now, setNow] = useState<Now>(() => ({
    view: session.view,
    step: null,
    lastScore: null,
    rolls: 0,
    selected: null,
    note: null,
  }));
  useLayoutEffect(
    () => session.subscribe((view, step) => setNow((old) => after(old, view, step))),
    [session],
  );

  const { view, step, selected, note } = now;
  const thrown = step?.before.turn?.held.map((held) => !held) ?? [];
  const { moves, hits, throwing, finish } = useThrow({
    roll: now.rolls,
    thrown,
    rollMs: view.rollMs,
    ground: () => options.groundOf(rollKey(view)),
  });
  const { feel } = options;
  useLayoutEffect(() => {
    // Dice that hurry do not fly, so there is nothing to hear.
    if (hits.length === 0 || !step || view.hurrying) return;
    feel.start(hits, view.seats[step.seat]?.kind === 'person', view.rollMs);
    return feel.stop;
  }, [hits]);
  useLayoutEffect(() => {
    if (view.hurrying) feel.stop();
  }, [view.hurrying]);
  useLayoutEffect(() => {
    if (throwing && view.hurrying) finish();
  });
  const settled = !view.rolling && !throwing;
  const table = tableOf(view, { selected, settled, lastScore: now.lastScore, note });

  const [said, setSaid] = useState({ text: '', count: 0 });
  const say = (text: string) => setSaid(({ count }) => ({ text, count: count + 1 }));
  const [celebrated, setCelebrated] = useState<Step | null>(null);
  const seen = useRef<Step | null>(null);
  useEffect(() => {
    if (!settled || !step || seen.current === step) return;
    seen.current = step;
    const text = saysStep(step, view.seats, view.hurrying);
    if (text) say(text);
    const dice = step.action.type === 'roll' && step.after.turn?.dice;
    if (dice && isYahtzee(dice) && !view.hurrying) setCelebrated(step);
  }, [settled, step]);
  useEffect(() => {
    if (!celebrated) return;
    const clock = setTimeout(() => setCelebrated(null), CELEBRATION_MS);
    return () => clearTimeout(clock);
  }, [celebrated]);
  const warning = view.problem || note ? table.line : null;
  useEffect(() => {
    if (warning) say(warning);
  }, [warning]);

  // Whose turn it is when the game opens, unless there was something to say in the meantime.
  useEffect(() => {
    if (!session.view.state.turn) return;
    const text = saysTurn(session.view.seats, session.view.state);
    const clock = setTimeout(
      () => setSaid((last) => (last.count === 0 ? { text, count: 1 } : last)),
      WELCOME_MS,
    );
    return () => clearTimeout(clock);
  }, [session]);

  /** Every roll of a person, however they ask for it. */
  const roll = () => void session.act({ type: 'roll' }, { rollMs: rollMsOf(options.rollLength) });

  /** Does what the button does now, if that is a regular roll. */
  const shaken = useRef(() => {});
  useLayoutEffect(() => {
    shaken.current = () => {
      // People wave their phone when they roll a Yahtzee. That must not roll it away.
      const dice = session.view.state.turn?.dice;
      const isJoy = celebrated !== null || (dice && isYahtzee(dice));
      if (table.button.does === 'roll' && !isJoy && !options.isCovered) roll();
    };
  });
  // All the time, also when a shake does nothing, because only then it is known when one is over.
  useEffect(() => (options.shake ? onShake(() => shaken.current()) : undefined), [options.shake]);

  const select = (row: Now['selected'], why: string | null = null) =>
    setNow((old) => ({ ...old, selected: row, note: why }));
  useEffect(() => {
    const onKey = ({ key }: KeyboardEvent) => {
      if (key === 'Escape') select(null);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  return {
    view,
    table,
    moves,
    /** Goes up when a roll starts. */
    rolls: now.rolls,
    said,
    celebrating: celebrated !== null,
    /** If something happened here, and the game was not just opened. */
    hasPlayed: step !== null,
    onDie(place: number) {
      // Not from the last render, so that quick taps on several dice all count.
      const held = session.view.state.turn?.held;
      if (!held) return;
      const next = held.map((isHeld, index) => (index === place ? !isHeld : isHeld));
      session.act({ type: 'hold', held: next as unknown as Held });
    },
    onRow({ row, canTap, blocked }: RowView) {
      if (!canTap) return;
      if (blocked) select(null, whyBlocked(table.rows));
      else if (options.oneTap) session.act({ type: 'score', row });
      else select(row === selected ? null : row);
    },
    onButton() {
      switch (table.button.does) {
        case 'roll':
        case 'useSavedRoll':
          return roll();
        case 'score':
          return selected ? void session.act({ type: 'score', row: selected }) : undefined;
        case 'hurry':
          return session.hurry();
        case 'tryAgain':
          return session.tryAgain();
        case 'goOnHere':
          return options.onReopen();
      }
    },
    onHurry() {
      if (table.button.does === 'hurry') session.hurry();
    },
  };
}
