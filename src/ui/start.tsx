import type { ComponentChildren } from 'preact';
import { Fragment } from 'preact';
import { ROWS } from '../game/index.ts';
import type { Setup, View } from '../session/index.ts';
import { APP_NAME } from './app-name.ts';
import type { DiceSkin } from './dice/index.ts';
import { LEVEL_NAMES, roundOf } from './game/words.ts';
import { SaveUnusedRolls } from './game-choices.tsx';
import { BotIcon, Icon } from './icons.tsx';
import { DiceRow, PageTitle, SOME_DICE } from './page.tsx';
import { draftOf, shownNames } from './setup.ts';
import './start.css';

type Props = {
  skin: DiceSkin;
  /** The same as the last one, unless someone changed it. */
  next: Setup;
  /** Only when a game is on. */
  gameOn: View | null;
  /** What to know first, such as about a game that cannot be opened. */
  note: string | null;
  /** About a new version. */
  news: ComponentChildren;
  onGoOn: () => void;
  /** Starts the next game. */
  onPlay: () => void;
  onChange: (next: Setup) => void;
  onSetup: () => void;
  onOpen: (page: 'statistics' | 'settings' | 'guide') => void;
};

/** The same as last time is one tap. */
export function Start(props: Props) {
  const { skin, next, gameOn, note, news, onGoOn, onPlay, onChange, onSetup, onOpen } = props;
  return (
    <main class="menu-page start">
      <header class="menu-head">
        <PageTitle>{APP_NAME}</PageTitle>
        <div class="menu-hero">
          <DiceRow dice={SOME_DICE} skin={skin} />
        </div>
      </header>
      <div class="menu-paper">
        <div class="menu-body">
          {note && <p class="start-note">{note}</p>}
          {news}
          {gameOn && (
            <button type="button" class="button start-button" onClick={onGoOn}>
              Go on{' '}
              <small>
                Round {roundOf(gameOn.state)} of {ROWS.length}
              </small>
            </button>
          )}
          <button
            type="button"
            class={`button start-button ${gameOn ? 'button-quiet' : ''}`}
            onClick={onPlay}
          >
            {gameOn ? 'New game' : 'Play'}
          </button>
          <button type="button" class="start-players" onClick={onSetup}>
            <span>Players and bots</span>{' '}
            <span class="start-change">
              Add or change <Icon name="next" size={18} />
            </span>{' '}
            <small>
              {gameOn && 'Next game: '}
              <WhoPlays setup={next} />
            </small>
          </button>
          <SaveUnusedRolls
            isOn={next.withSavedRolls}
            isLater={gameOn !== null}
            onChange={(withSavedRolls) => onChange({ ...next, withSavedRolls })}
          />
          <nav class="start-more">
            <button type="button" onClick={() => onOpen('statistics')}>
              Statistics
            </button>
            <button type="button" onClick={() => onOpen('settings')}>
              Settings
            </button>
            <button type="button" onClick={() => onOpen('guide')}>
              How to play
            </button>
          </nav>
        </div>
      </div>
    </main>
  );
}

/** Everyone in the order of play, each bot with its level, and whose statistics count if that is not the usual. */
function WhoPlays({ setup }: { setup: Setup }) {
  const { seats, you } = setup;
  const names = shownNames(draftOf(setup));
  const isAlone = seats.filter(({ kind }) => kind === 'person').length === 1;
  return (
    <>
      {seats.map((seat, place) => (
        <Fragment key={names[place]}>
          <span class="start-name">
            {seat.kind === 'bot' && (
              <>
                <BotIcon />
                <span class="unseen">Bot </span>
              </>
            )}
            {names[place]}
            {seat.kind === 'bot' && ` (${LEVEL_NAMES[seat.level].toLowerCase()})`}
          </span>
          {place < seats.length - 1 && ', '}
        </Fragment>
      ))}
      {!(isAlone && you !== null) && (
        <span class="start-you"> Statistics for {you === null ? 'nobody' : names[you]}</span>
      )}
    </>
  );
}
