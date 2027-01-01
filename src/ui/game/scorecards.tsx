import type { ComponentChildren } from 'preact';
import type { Row } from '../../game/index.ts';
import { ROWS, totals, UPPER_ROWS } from '../../game/index.ts';
import { BotIcon } from '../icons.tsx';
import { useLargeText } from '../large-text.ts';
import { useMedia } from '../use-media.ts';
import { Points } from './points.tsx';
import './scorecards.css';
import type { Player, RowView } from './table.ts';
import { bonusOf, ROW_NAMES } from './words.ts';

/** Where the cards can be larger, with the names in full. */
const ROOMY = '(min-width: 1200px) and (min-height: 700px)';
const LAST_UPPER = UPPER_ROWS.at(-1);
const extraOf = ({ card }: Player) => totals(card).extraYahtzeeBonus;

type Props = {
  players: readonly Player[];
  /** Whose columns stand out. */
  marked: readonly number[];
};

/** All cards side by side, only to look at. Small enough for six players on a small phone. */
export function Scorecards({ players, marked }: Props) {
  const isLarge = useLargeText();
  const isRoomy = useMedia(ROOMY) && !isLarge;
  const isTight = !isRoomy && players.some(({ total }) => total > 999);
  /** Few enough for their names in full. */
  const isFew = players.length < 4;
  const longest = Math.max(...players.map(({ name }) => name.length));
  const line = (name: string, value: (player: Player) => ComponentChildren, kind = '') => (
    <tr key={name} class={kind}>
      <th scope="row">{name}</th>
      {players.map((player) => (
        <td key={player.seat} class={marked.includes(player.seat) ? 'cards-marked' : ''}>
          {value(player)}
        </td>
      ))}
    </tr>
  );
  return (
    <table
      class={`cards ${isRoomy ? 'cards-roomy' : ''} ${isTight ? 'cards-tight' : ''} ${isFew ? 'cards-few' : ''}`}
      style={{ '--players': players.length, '--letters': longest }}
    >
      <Names players={players} marked={marked} short={!isFew && !isRoomy} />
      <tbody>
        {ROWS.flatMap((row) => [
          line(ROW_NAMES[row], ({ card }) => card.rows[row]),
          row === LAST_UPPER && line('Bonus', ({ card }) => bonusPoints(card), 'cards-soft'),
        ])}
        {line('Extra Yahtzees', (player) => extraOf(player) || null, 'cards-soft')}
        {line('Total', ({ total }) => total, 'cards-total')}
      </tbody>
    </table>
  );
}

const bonusPoints = (card: Player['card']) => totals(card).upperBonus || null;

/** All cards of a game that is on. The one of `player` can be used. */
export function LiveScorecards({
  players,
  player,
  rows,
  corner,
  onRow,
}: {
  players: readonly Player[];
  player: Player;
  rows: readonly RowView[];
  corner: ComponentChildren;
  onRow: (row: RowView) => void;
}) {
  const byRow = new Map<Row, RowView>(rows.map((view) => [view.row, view]));
  const marked = [player.seat];
  const isMany = players.length > 4;
  const isNarrow = !useMedia(ROOMY) && isMany;
  return (
    <table
      class={`cards cards-live ${isMany ? 'cards-many' : ''} ${isNarrow ? 'cards-narrow' : ''}`}
    >
      <Names players={players} marked={marked} corner={corner} withTotals short={isNarrow} />
      <tbody>
        {ROWS.flatMap((name) => {
          const row = byRow.get(name) as RowView;
          const line = (
            <tr key={name} class={row.selected ? 'cards-selected' : ''} onClick={() => onRow(row)}>
              <th scope="row">{row.name}</th>
              {players.map((each) =>
                each === player ? (
                  <td key={each.seat} class="cards-marked">
                    <button type="button" aria-label={row.label} aria-disabled={!row.canTap}>
                      <Points row={row} />
                    </button>
                  </td>
                ) : (
                  <td key={each.seat}>
                    {name === 'yahtzee' && extraOf(each) > 0 && (
                      <span class="points-extra">+{extraOf(each)}</span>
                    )}
                    {each.card.rows[name]}
                  </td>
                ),
              )}
            </tr>
          );
          return name === LAST_UPPER ? [line, bonusLine(players, marked)] : line;
        })}
      </tbody>
    </table>
  );
}

const bonusLine = (players: readonly Player[], marked: readonly number[]) => (
  <tr key="bonus" class="cards-bonus cards-soft">
    <th scope="row">Bonus</th>
    {players.map(({ seat, card }) => {
      const { text, label } = bonusOf(card);
      return (
        <td key={seat} class={marked.includes(seat) ? 'cards-marked' : ''}>
          <span aria-hidden="true">{text}</span>
          <span class="unseen">{label}</span>
        </td>
      );
    })}
  </tr>
);

/** Longer names do not fit next to three others, not even on a laptop. */
const LONG = 8;

function Names(
  props: Props & { corner?: ComponentChildren; withTotals?: boolean; short: boolean },
) {
  const { players, marked, corner, withTotals } = props;
  const isLong = players.some(({ name }) => name.length > LONG);
  const short = props.short || (players.length > 3 && isLong);
  return (
    <thead>
      <tr>
        <td>{corner}</td>
        {players.map((player) => (
          <th
            key={player.seat}
            scope="col"
            class={marked.includes(player.seat) ? 'cards-marked' : ''}
          >
            <PlayerName player={player} short={short} />
            {withTotals && <b>{player.total}</b>}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** With a robot for a bot, and everything in full for a screen reader. */
export function PlayerName({ player, short }: { player: Player; short: boolean }) {
  return (
    <span class="player">
      {player.isBot && <BotIcon />}
      <span class="player-name" aria-hidden="true">
        {short ? player.shortName : player.name}
      </span>
      <span class="unseen">{player.fullName}</span>
    </span>
  );
}
