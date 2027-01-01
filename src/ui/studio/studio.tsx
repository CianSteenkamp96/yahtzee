import type { ComponentChildren } from 'preact';
import { ROWS, UPPER_ROWS } from '../../game/index.ts';
import { DieView } from '../dice/index.ts';
import { Celebration } from '../game/celebration.tsx';
import type { LookProps } from '../game/look.ts';
import { Points } from '../game/points.tsx';
import { Rolls } from '../game/rolls.tsx';
import { LiveScorecards, PlayerName } from '../game/scorecards.tsx';
import type { Table } from '../game/table.ts';
import { bonusOf } from '../game/words.ts';
import { MenuIcon } from '../icons.tsx';
import { useLargeText } from '../large-text.ts';
import { useFocusOnOpen } from '../page.tsx';
import { useMedia } from '../use-media.ts';
import './studio.css';

/** From here on there is room for all cards with rows of 44 px. */
const WIDE = '(min-width: 1000px) and (min-height: 700px)';

/** Big dice on a coloured floor, and the scores on paper. */
export function Studio(props: LookProps) {
  const { table, onRow, onCards, onMenu, onButton } = props;
  const { player, players, rows } = table;
  const isWide = useMedia(WIDE) && !useLargeText();
  const title = useFocusOnOpen();
  const menu = (
    <button type="button" class="studio-menu" aria-label="Menu" onClick={onMenu}>
      <MenuIcon />
    </button>
  );
  const top = (
    <div class="studio-top">
      <h1 ref={title} tabIndex={-1}>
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
        {/* On the floor, but after the rows, because that is the order in which you use them. */}
        <BigButton table={table} onButton={onButton} />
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
      <Floor {...props}>
        <BigButton table={table} onButton={onButton} />
      </Floor>
    </main>
  );
}

function Others({ table, onCards }: Pick<LookProps, 'table' | 'onCards'>) {
  const others = table.players.filter((each) => each !== table.player);
  if (others.length === 0) return null;
  const isLarge = useLargeText();
  const isTight = others.length > 2 || isLarge;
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
  const rows = table.rows.map((row) => (
    <button
      key={row.row}
      type="button"
      class={`studio-row ${row.selected ? 'studio-row-selected' : ''} ${row.blocked ? 'studio-row-blocked' : ''}`}
      aria-label={row.label}
      aria-disabled={!row.canTap}
      onClick={() => onRow(row)}
    >
      <span class="studio-row-name">{row.name}</span>
      <Points row={row} />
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

function Floor(props: LookProps & { top?: ComponentChildren; children?: ComponentChildren }) {
  const { table, skin, moves, celebrating, onDie, onHurry, top, children } = props;
  const { dice, held, sign, line } = table;
  return (
    <div class="studio-floor">
      {top}
      <p class={`studio-line ${celebrating ? 'studio-line-big' : ''}`}>{line}</p>
      {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: the button does the same for the keyboard. */}
      <div class="studio-area" onClick={onHurry}>
        {sign && (
          <p
            class={`studio-sign ${sign.below ? 'studio-sign-long' : ''}`}
            key={`${sign.above} ${sign.big}`}
          >
            {sign.above} <strong style={{ '--letters': sign.big.length }}>{sign.big}</strong>{' '}
            {sign.below}
          </p>
        )}
        {/* Always there, because a die that appears during a throw lies still. */}
        <div class={`studio-dice ${dice ? '' : 'studio-dice-away'}`} ref={props.diceRef}>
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
      {children}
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
        <Rolls left={rollsLeft} />
        {savedRolls !== null && <span>{savedRolls} saved</span>}
      </span>
    </button>
  );
}
