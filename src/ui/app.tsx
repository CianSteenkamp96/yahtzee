import { useEffect, useRef, useState } from 'preact/hooks';
import type { Games, Session, Setup } from '../session/index.ts';
import { GameScreen } from './game/game-screen.tsx';
import { Page, PageButtons } from './page.tsx';
import type { Settings } from './settings.ts';
import { coloursOf, skinOf } from './settings.ts';
import { Start } from './start.tsx';

type Trouble = { title: string; text: string; again: () => void };
type Place =
  | { at: 'opening' }
  /** `gameOn` is the `id` of a game that can go on. */
  | { at: 'start'; note: string | null; gameOn: string | null }
  | { at: 'game'; session: Session; key: number }
  | ({ at: 'trouble' } & Trouble);

const NOTES = {
  none: null,
  broken: 'There is an older game that cannot be opened. It stays on this device.',
  newer: 'There is a game from a newer version of this app. It stays on this device.',
};

/** Decides what is on the screen: the start, a game, or what is wrong. */
export function App({ games, settings }: { games: Games; settings: Settings }) {
  const [place, setPlace] = useState<Place>({ at: 'opening' });
  const opened = useRef(0);

  const show = (session: Session) => setPlace({ at: 'game', session, key: ++opened.current });
  const cannotSave = (again: () => void) =>
    setPlace({
      at: 'trouble',
      title: 'Cannot save',
      text: 'Your games are saved on this device, and that does not work now. Maybe this is a private window, or the device is full.',
      again,
    });

  async function open(): Promise<void> {
    setPlace({ at: 'opening' });
    const result = await games.open();
    if (result.status === 'ready') return show(result.session);
    if (result.status === 'no-storage') return cannotSave(open);
    setPlace({ at: 'start', note: NOTES[result.status], gameOn: null });
  }

  async function start(setup: Setup, replaces: string | null): Promise<void> {
    setPlace({ at: 'opening' });
    const result = await games.start(setup, replaces);
    if (result.ok) return show(result.session);
    switch (result.reason) {
      case 'game-on':
        return open();
      case 'no-storage':
        return cannotSave(() => start(setup, replaces));
      case 'newer':
        return setPlace({
          at: 'trouble',
          title: 'Update first',
          text: 'The games on this device are from a newer version of this app. They are all kept.',
          again: open,
        });
      case 'invalid':
        throw new Error('The start made a game that is not allowed');
    }
  }

  /** The bots wait, because nobody listens to the session any more. Going on opens the game again. */
  function leave(session: Session) {
    const { id, state } = session.view;
    setPlace({ at: 'start', note: null, gameOn: state.turn ? id : null });
  }

  useEffect(() => void open(), []);

  return (
    <div class="app" style={coloursOf(settings)}>
      {place.at === 'opening' && <Page hero={<p class="page-late">Opening your game</p>} />}
      {place.at === 'start' && (
        <Start
          skin={skinOf(settings)}
          note={place.note}
          onStart={(setup) => start(setup, place.gameOn)}
          onGoOn={place.gameOn === null ? null : open}
        />
      )}
      {place.at === 'game' && (
        <GameScreen
          key={place.key}
          session={place.session}
          settings={settings}
          onReopen={open}
          onLeave={() => leave(place.session)}
          onAgain={(setup) => start(setup, null)}
        />
      )}
      {place.at === 'trouble' && <TroublePage {...place} />}
    </div>
  );
}

const TroublePage = ({ title, text, again }: Trouble) => (
  <Page
    hero={
      <div role="alert">
        <h1 class="page-title">{title}</h1>
        <p class="page-text">{text}</p>
      </div>
    }
  >
    <PageButtons>
      <button type="button" class="button" onClick={again}>
        Try again
      </button>
    </PageButtons>
  </Page>
);
