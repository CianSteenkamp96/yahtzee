import type { RefObject } from 'preact';
import type { DiceSkin, useThrow } from '../dice/index.ts';
import type { RowView, Table } from './table.ts';

/** What every look gets. It decides only where things go and how they look. See decision 0009. */
export type LookProps = {
  readonly table: Table;
  readonly skin: DiceSkin;
  /** For each die its way through the air, for `DieView`. */
  readonly moves: ReturnType<typeof useThrow>['moves'];
  /** For the element that holds the five dice. */
  readonly diceRef: RefObject<HTMLDivElement | null>;
  /** A Yahtzee was just rolled. */
  readonly celebrating: boolean;
  readonly onDie: (place: number) => void;
  readonly onRow: (row: RowView) => void;
  /** The big button, whatever it does now. */
  readonly onButton: () => void;
  /** A tap on the dice of a bot. Does nothing when it is no bot's turn. */
  readonly onHurry: () => void;
  /** Shows all scorecards. */
  readonly onCards: () => void;
  readonly onMenu: () => void;
};
