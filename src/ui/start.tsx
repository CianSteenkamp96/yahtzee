import type { ComponentChildren } from 'preact';
import { Fragment } from 'preact';
import { ROWS } from '../game/index.ts';
import type { Setup, View } from '../session/index.ts';
import { APP_NAME } from './app-name.ts';
import type { DiceSkin } from './dice/index.ts';
import { roundOf } from './game/words.ts';
import { BotIcon } from './icons.tsx';
import { DiceRow, LinkLine, PageTitle, SOME_DICE } from './page.tsx';
import { draftOf, setupOf, shownNames } from './setup.ts';
import './start.css';

type Props = {
  skin: DiceSkin;
  /** The setup of the last game, or `null` the first time. */
  last: Setup | null;
  /** Only when a game is on. */
  gameOn: View | null;
  /** What to know first, such as about a game that cannot be opened. */
  note: string | null;
  /** About a new version. */
  news: ComponentChildren;
  /** A game that was set aside, when there is one. */
  other: ComponentChildren;
  onGoOn: () => void;
  onPlay: (setup: Setup) => void;
  onSetup: () => void;
  onOpen: (page: 'statistics' | 'settings' | 'guide') => void;
};

/** The same as last time is one tap. */
export function Start(props: Props) {
  const { skin, last, gameOn, note, news, other, onGoOn, onPlay, onSetup, onOpen } = props;
  const setup = setupOf(draftOf(last));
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
          {other}
          <button
            type="button"
            class={`button start-button ${gameOn ? 'button-quiet' : ''}`}
            onClick={() => onPlay(setup)}
          >
            {gameOn ? 'New game' : 'Play'}{' '}
            <small>
              <WhoPlays setup={setup} />
            </small>
          </button>
          <LinkLine name="Change players" onClick={onSetup} />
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

/** Everything that was chosen, as far as it is not the usual. */
function WhoPlays({ setup }: { setup: Setup }) {
  const { seats, you, withSavedRolls } = setup;
  const names = shownNames(draftOf(setup));
  const isAlone = seats.filter(({ kind }) => kind === 'person').length === 1;
  const owner = you === null ? 'nobody' : names[you];
  const more = [
    withSavedRolls && 'Saved rolls',
    !(isAlone && you !== null) && `Statistics for ${owner}`,
  ].filter(Boolean);
  return (
    <>
      <span>
        {seats.map(({ kind }, seat) => (
          <Fragment key={names[seat]}>
            {seat > 0 && (seat === seats.length - 1 ? ' and ' : ', ')}
            <span class="start-name">
              {kind === 'bot' && (
                <>
                  <BotIcon />
                  <span class="unseen">Bot </span>
                </>
              )}
              {names[seat]}
            </span>
          </Fragment>
        ))}
      </span>
      {more.length > 0 && <span> {more.join('. ')}</span>}
    </>
  );
}
