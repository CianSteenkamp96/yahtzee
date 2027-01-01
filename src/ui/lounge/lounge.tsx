import type { CSSProperties } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import type { Row } from '../../game/index.ts';
import { ROWS, UPPER_ROWS } from '../../game/index.ts';
import { DieView } from '../dice/index.ts';
import { Celebration } from '../game/celebration.tsx';
import type { LookProps } from '../game/look.ts';
import { isGood, Points } from '../game/points.tsx';
import { Rolls } from '../game/rolls.tsx';
import { PlayerName } from '../game/scorecards.tsx';
import type { RowView } from '../game/table.ts';
import { bonusOf } from '../game/words.ts';
import { MenuIcon } from '../icons.tsx';
import { useLargeText } from '../large-text.ts';
import { useFocusOnOpen } from '../page.tsx';
import { useMedia } from '../use-media.ts';
import { lieOf, TRAY } from './lie.ts';
import './lounge.css';

/** From here on there is room for names in full. */
const ROOMY = '(min-width: 1000px) and (orientation: landscape)';
const SHORT_NAMES: Partial<Record<Row, string>> = {
  threeOfAKind: '3 of a kind',
  fourOfAKind: '4 of a kind',
  smallStraight: 'Sm. straight',
  largeStraight: 'Lg. straight',
};

/** Three names of at most this many letters fit next to their totals on a small phone. */
const SHORT = 5;

/** A long name gets smaller letters. The robot of a bot takes the room of two. */
const lettersOf = (text: string, isBot = false) =>
  ({ '--letters': text.length + (isBot ? 2 : 0) }) as CSSProperties;

/** Dice land in a round tray, and the ones you hold move to a rail. */
export function Lounge(props: LookProps) {
  const { table, onRow, onMenu } = props;
  const { player, rows, round } = table;
  const isLarge = useLargeText();
  const isRoomy = useMedia(ROOMY) && !isLarge;
  const title = useFocusOnOpen();
  const tiles = rows.map((row) => (
    <Tile
      key={row.row}
      row={row}
      name={(!isRoomy && SHORT_NAMES[row.row]) || row.name}
      onTap={() => onRow(row)}
    />
  ));
  const bonus = bonusOf(player.card);
  return (
    <main class="lounge">
      <Pills {...props} short={!isRoomy && table.players.length > 3} />
      <div class="lounge-top">
        <div>
          <h1 ref={title} tabIndex={-1} style={lettersOf(player.name, player.isBot)}>
            <PlayerName player={player} short={false} />
          </h1>
          <p class="lounge-round" aria-hidden="true">
            <span>Round </span>
            {round}/{ROWS.length}
          </p>
          <p class="unseen">
            Round {round} of {ROWS.length}
          </p>
        </div>
        <button type="button" class="lounge-menu" aria-label="Menu" onClick={onMenu}>
          <MenuIcon />
        </button>
      </div>
      <Dice {...props} />
      <div class="lounge-tiles lounge-upper">{tiles.slice(0, UPPER_ROWS.length)}</div>
      <div class="lounge-tiles lounge-lower">
        {tiles.slice(UPPER_ROWS.length)}
        <div class="lounge-tile lounge-bonus">
          <span class="lounge-tile-name" aria-hidden="true">
            Bonus
          </span>
          <span class="lounge-tile-points" aria-hidden="true">
            {bonus.text}
          </span>
          <span class="unseen">{bonus.label}</span>
        </div>
      </div>
      <BigButton {...props} />
    </main>
  );
}

/** Everyone's total. The one of the card that shows is lit. */
function Pills({ table, onCards, short }: LookProps & { short: boolean }) {
  const { players, player } = table;
  const isLarge = useLargeText();
  // Large text takes the rows that it needs, so the names stay next to their totals.
  const isMany =
    players.length > 3 ||
    (!isLarge && players.length > 2 && players.some(({ name }) => name.length > SHORT));
  return (
    <button
      type="button"
      class={`lounge-pills ${isMany ? 'lounge-pills-many' : ''}`}
      style={{ '--players': players.length } as CSSProperties}
      onClick={onCards}
    >
      <span class="unseen">All scorecards. </span>
      {players.map((each) => (
        <span key={each.seat} class={`lounge-pill ${each === player ? 'lounge-pill-lit' : ''}`}>
          <PlayerName player={each} short={short} /> <b>{each.total}</b>
        </span>
      ))}
    </button>
  );
}

function Tile(props: { row: RowView; name: string; onTap: () => void }) {
  const { row, name, onTap } = props;
  const kind =
    (row.selected && 'lounge-tile-selected') ||
    (isGood(row) && 'lounge-tile-good') ||
    (row.points === null && 'lounge-tile-open');
  return (
    <button
      type="button"
      class={`lounge-tile ${kind || ''}`}
      aria-label={row.label}
      aria-disabled={!row.canTap}
      onClick={onTap}
    >
      <span class="lounge-tile-name">{name}</span>
      <span class="lounge-tile-points">
        <Points row={row} />
      </span>
    </button>
  );
}

/**
 * If the dice slide to where they have to be. They do after a hold, but not after a roll: then the
 * throw brings them, or nothing when bots hurry or the device asks for less motion.
 */
function useSlides(roll: string, held: string): boolean {
  const [last, setLast] = useState({ roll, held, slides: false });
  if (roll === last.roll && held === last.held) return last.slides;
  const slides = roll === last.roll;
  setLast({ roll, held, slides });
  return slides;
}

/** The tray and the rail, with the same five dice on both, so that each stays the same element. */
function Dice({ table, skin, moves, diceRef, celebrating, onDie, onHurry }: LookProps) {
  const { roll, dice, held, sign, line } = table;
  const lies = useMemo(() => lieOf(roll), [roll]);
  const slides = useSlides(roll, held.join());
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: the button does the same for the keyboard.
    <div class="lounge-area" onClick={onHurry}>
      <div class="lounge-table" style={{ '--tray': TRAY } as CSSProperties}>
        <div class="lounge-tray" />
        <div class="lounge-rail">
          {held.map((_, place) => (
            <i key={place} />
          ))}
        </div>
        {sign && (
          <p class="lounge-sign" key={`${sign.above} ${sign.big}`} style={lettersOf(sign.big)}>
            {sign.above} <strong>{sign.big}</strong> {sign.below}
          </p>
        )}
        {/* Always there, because a die that appears during a throw lies still. */}
        <div
          ref={diceRef}
          class={`lounge-dice ${slides ? 'lounge-dice-slide' : ''} ${dice ? '' : 'lounge-dice-away'}`}
        >
          {lies.map(({ x, y, angle }, place) => (
            <div
              key={place}
              class={`lounge-die ${held[place] ? 'lounge-die-held' : ''}`}
              style={{ '--x': x, '--y': y, '--place': place } as CSSProperties}
            >
              <DieView
                index={place}
                value={dice?.[place] ?? null}
                held={held[place] ?? false}
                skin={skin}
                angle={held[place] ? 0 : angle}
                move={moves[place]}
                onTap={table.canHold ? () => onDie(place) : undefined}
              />
            </div>
          ))}
        </div>
        {line && <p class={`lounge-line ${celebrating ? 'lounge-line-big' : ''}`}>{line}</p>}
        {celebrating && <Celebration />}
      </div>
    </div>
  );
}

function BigButton({ table, onButton }: LookProps) {
  const { button, rollsLeft, savedRolls } = table;
  return (
    <button
      type="button"
      class={`lounge-button ${button.passive ? 'lounge-button-passive' : ''}`}
      aria-disabled={button.does === null}
      onClick={onButton}
    >
      <span class="lounge-button-main">
        <b>{button.label}</b>
        <Rolls left={rollsLeft} />
      </span>
      {savedRolls !== null && (
        <span class="lounge-saved">
          <b>{savedRolls}</b> saved
        </span>
      )}
    </button>
  );
}
