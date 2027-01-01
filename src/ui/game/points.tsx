import { LockIcon } from '../icons.tsx';
import type { RowView } from './table.ts';

/** If the dice on the table give something in this row. */
export const isGood = ({ worth }: RowView) =>
  worth !== null && (worth.points > 0 || worth.extraYahtzee);

/** What stands in a row: its points, what it is worth now, or that it is blocked. */
export function Points({ row, extra = 0 }: { row: RowView; extra?: number }) {
  if (row.points !== null) {
    return (
      <>
        {row.row === 'yahtzee' && extra > 0 && <span class="points-extra">+{extra}</span>}
        <b class="points">{row.points}</b>
      </>
    );
  }
  if (row.blocked) return <LockIcon />;
  if (!row.worth) return null;
  return <span class={isGood(row) ? 'points-worth' : 'points-none'}>{row.worth.points}</span>;
}
