import { REGULAR_ROLLS, ROWS, totals, UPPER_ROWS } from '../../game/index.ts';
import { DieView } from '../dice/index.ts';
import { Celebration } from '../game/celebration.tsx';
import type { LookProps } from '../game/look.ts';
import { Points } from '../game/points.tsx';
import { LiveScorecards, PlayerName } from '../game/scorecards.tsx';
import type { Table } from '../game/table.ts';
import { bonusOf } from '../game/words.ts';
import { MenuIcon } from '../icons.tsx';
import { useMedia } from '../use-media.ts';
import './studio.css';

/** From here on there is room for all cards with rows of 44 px. */
const WIDE = '(min-width: 1000px) and (min-height: 700px)';

/** Big dice on a coloured floor, and the scores on paper. */
export function Studio(props: LookProps) {
  const { table, onRow, onCards, onMenu } = props;
  const { player, players, rows } = table;
  const isWide = useMedia(WIDE);
  const menu = (
    <button type="button" class="studio-menu" aria-label="Menu" onClick={onMenu}>
      <MenuIcon />
    </button>
  );
  const top = (
    <div class="studio-top">
      <h1>
        <PlayerName player={player} short={false} />
      </h1>
      <span>
        Round {table.round} of {ROWS.length}
      </span>
      {!isWide && menu}
    </div>
  );
  if (isWide) {
    return (
      <main class="studio studio-wide">
        <Floor {...props} top={top} />
        <div class="studio-paper">
          <LiveScorecards
            players={players}
            player={player}
            rows={rows}
            corner={menu}
            onRow={onRow}
          />
        </div>
      </main>
    );
  }
  return (
    <main class="studio">
      <div class="studio-paper">
        {top}
        <div class="studio-scores">
          <div class={`studio-total ${player.total > 999 ? 'studio-total-long' : ''}`}>
            {player.total}
            <span class="unseen"> points</span>
          </div>
          <Others table={table} onCards={onCards} />
        </div>
        <Card table={table} onRow={onRow} />
      </div>
      <Floor {...props} />
    </main>
  );
}

function Others({ table, onCards }: Pick<LookProps, 'table' | 'onCards'>) {
  const others = table.players.filter((each) => each !== table.player);
  if (others.length === 0) return null;
  const isTight = others.length > 2;
  return (
    <button
      type="button"
      class={`studio-others ${isTight ? 'studio-others-tight' : ''}`}
      onClick={onCards}
    >
      <span class="unseen">All scorecards. </span>
      {others.map((each) => (
        <span key={each.seat}>
          <PlayerName player={each} short={isTight} /> <b>{each.total}</b>
        </span>
      ))}
    </button>
  );
}

function Card({ table, onRow }: Pick<LookProps, 'table' | 'onRow'>) {
  const { card } = table.player;
  const bonus = bonusOf(card);
  const extra = totals(card).extraYahtzeeBonus;
  const rows = table.rows.map((row) => (
    <button
      key={row.row}
      type="button"
      class={`studio-row ${row.selected ? 'studio-row-selected' : ''} ${row.blocked ? 'studio-row-blocked' : ''}`}
      aria-label={row.row === 'yahtzee' && extra > 0 ? `${row.label}, plus ${extra}` : row.label}
      aria-disabled={!row.canTap}
      onClick={() => onRow(row)}
    >
      <span class="studio-row-name">{row.name}</span>
      <Points row={row} extra={extra} />
    </button>
  ));
  return (
    <div class="studio-card">
      {rows.slice(0, UPPER_ROWS.length)}
      <div class="studio-row studio-bonus">
        <span class="studio-row-name" aria-hidden="true">
          Bonus
        </span>
        <span class={bonus.earned ? 'points' : ''} aria-hidden="true">
          {bonus.text}
        </span>
        <span class="unseen">{bonus.label}</span>
      </div>
      {rows.slice(UPPER_ROWS.length)}
    </div>
  );
}

const PLACES = [0, 1, 2, 3, 4] as const;
const ROLLS = Array.from({ length: REGULAR_ROLLS }, (_, index) => index);

function Floor(props: LookProps & { top?: preact.ComponentChildren }) {
  const { table, skin, moves, celebrating, onDie, onButton, onHurry, top } = props;
  const { dice, held, sign, line } = table;
  return (
    <div class="studio-floor">
      {top}
      <p class={`studio-line ${celebrating ? 'studio-line-big' : ''}`}>{line}</p>
      {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: the button does the same for the keyboard. */}
      <div class="studio-area" onClick={onHurry}>
        {sign && (
          <p class="studio-sign" key={`${sign.above} ${sign.big}`}>
            {sign.above} <strong style={{ '--letters': sign.big.length }}>{sign.big}</strong>{' '}
            {sign.below}
          </p>
        )}
        {/* Always there, because a die that appears during a throw lies still. */}
        <div class={`studio-dice ${dice ? '' : 'studio-dice-away'}`}>
          {PLACES.map((place) => (
            <DieView
              key={place}
              index={place}
              value={dice?.[place] ?? null}
              held={held[place]}
              skin={skin}
              move={moves[place]}
              onTap={table.canHold ? () => onDie(place) : undefined}
            />
          ))}
        </div>
      </div>
      <BigButton table={table} onButton={onButton} />
      {celebrating && <Celebration />}
    </div>
  );
}

function BigButton({ table, onButton }: { table: Table; onButton: () => void }) {
  const { button, rollsLeft, savedRolls } = table;
  return (
    <button
      type="button"
      class={`studio-button ${button.passive ? 'studio-button-passive' : ''}`}
      aria-disabled={button.does === null}
      onClick={onButton}
    >
      <b>{button.label}</b>
      <span class="studio-rolls">
        <span class="unseen">
          , {rollsLeft} {rollsLeft === 1 ? 'roll' : 'rolls'} left
        </span>
        {ROLLS.map((dot) => (
          <i key={dot} class={dot < rollsLeft ? '' : 'studio-roll-used'} />
        ))}
        {savedRolls !== null && <span class="studio-saved">{savedRolls} saved</span>}
      </span>
    </button>
  );
}
