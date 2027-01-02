import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppUpdates, Update } from '../platform/android-updates.ts';
import { matchBars } from '../platform/bars.ts';
import { isSafariTab } from '../platform/keep-storage.ts';
import type { Games, Session, Setup } from '../session/index.ts';
import { AboutPage, VERSION } from './about.tsx';
import { Dialog } from './dialog.tsx';
import { GameScreen } from './game/game-screen.tsx';
import { roundOf } from './game/words.ts';
import { Guide } from './guide/guide.tsx';
import { LargeTextProvider, useTextScale } from './large-text.ts';
import { watchLastInput } from './last-input.ts';
import './lounge/menus.css';
import { NewVersion, SearchVersion } from './new-version.tsx';
import { Page, PageButtons, PageTitle } from './page.tsx';
import type { Place } from './pages.ts';
import { pagesOn } from './pages.ts';
import type { Settings } from './settings.ts';
import { coloursOf, skinOf } from './settings.ts';
import { SettingsPage } from './settings-page.tsx';
import type { SettingsStore } from './settings-store.ts';
import { changedSetup, nextSetup } from './setup.ts';
import { SetupPage } from './setup-page.tsx';
import type { Speaker } from './sounds/index.ts';
import { Start } from './start.tsx';
import { StatsPage } from './stats/stats-page.tsx';
import { THEMES } from './themes.ts';
import { useShaking } from './use-shaking.ts';

/** What the storage gave. `session` is the last game, also when it is over. */
type Opened = { session: Session | null; note: string | null; key: number };
/**
 * Shows instead of the page: that we wait, or what is wrong. Only on the place where it was asked, so
 * going back is always possible. `null` is everywhere: until the first answer no page works.
 */
type Halt = { at: Place | null; trouble: Trouble | null };
type Trouble = { title: string; text: string; again: () => void };

const NOTES = {
  none: null,
  broken: 'There is an older game that cannot be opened. It stays on this device.',
  newer: 'There is a game from a newer version of this app. It stays on this device.',
};

/** Before the first game, because games in the tab do not move along. */
const HOME_SCREEN_FIRST =
  'First put this app on your home screen: tap Share, then Add to Home Screen. Safari deletes the games in a tab that you do not open for 7 days.';

type Props = {
  games: Games;
  store: SettingsStore;
  speaker: Speaker;
  /** Only in the Android app. */
  updates: AppUpdates | null;
  /** Gets a question, which tells if a new version may take over now. Without a game, a choice or a save to lose. */
  onReady: (isQuiet: () => Promise<boolean>) => void;
};

/** Decides what is on the screen, and is the only one that opens, starts and ends games. */
export function App({ games, store, speaker, updates, onReady }: Props) {
  const [pages] = useState(() => pagesOn(window));
  const [place, setPlace] = useState(pages.place);
  const [settings, setSettings] = useState(store.read);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [halt, setHalt] = useState<Halt | null>(null);
  /** What waits for an answer about the game that is on. */
  const [wanted, setWanted] = useState<Setup | null>(null);
  const count = useRef(0);
  const [update, setUpdate] = useState<Update | null>(null);
  /** What the storage said last. */
  const [answer, setAnswer] = useState<{ status: string } | null>(null);

  const session = opened?.session ?? null;
  const gameOn = session?.view.state.turn ? session.view : null;
  const last = session?.view ?? null;
  const next = nextSetup(settings.nextGame, last);
  function changeNext(setup: Setup): boolean {
    const isAsBefore = JSON.stringify(setup) === JSON.stringify(nextSetup(null, last));
    return change({ nextGame: isAsBefore ? null : { after: last?.id ?? null, setup } });
  }
  const skin = skinOf(settings);

  const have = (session: Session | null, note: string | null = null) => {
    setOpened({ session, note, key: ++count.current });
    setHalt(null);
  };
  const cannotSave = (again: () => void): Trouble => ({
    title: 'Cannot save',
    text: 'Your games are saved on this device, and that does not work now. Maybe this is a private window, or the device is full.',
    again,
  });

  /** Reads the last game again, because another tab may have played on. `false` if that does not work. */
  async function open(thenPlay: boolean): Promise<boolean> {
    const from = pages.place;
    const at = opened ? from : null;
    setHalt({ at, trouble: null });
    const result = await games.open();
    setAnswer({ status: result.status });
    readSettings();
    // Who went on to another page in the meantime stays there.
    const play = () => thenPlay && pages.place === from;
    if (result.status === 'no-storage') {
      setHalt({ at, trouble: cannotSave(() => open(play())) });
      return false;
    }
    if (result.status === 'ready') {
      have(result.session);
      if (play()) pages.enter('game');
    } else {
      have(null, NOTES[result.status]);
    }
    return true;
  }

  async function start(setup: Setup, replaces: string | null): Promise<void> {
    const from = pages.place;
    setHalt({ at: from, trouble: null });
    const result = await games.start(setup, replaces);
    setAnswer({ status: result.ok || result.reason === 'game-on' ? 'ready' : result.reason });
    const stays = () => pages.place === from;
    if (result.ok) {
      have(result.session);
      // It no longer counts, and this way it also does not when this game cannot be read later.
      if (settings.nextGame) change({ nextGame: null });
      if (stays()) pages.enter('game');
      return;
    }
    switch (result.reason) {
      case 'game-on':
        // From another tab. The start shows it, and asks again.
        if ((await open(false)) && stays()) pages.enter('start');
        return;
      case 'no-storage':
        return setHalt({ at: from, trouble: cannotSave(() => start(setup, replaces)) });
      case 'newer':
        return setHalt({
          at: from,
          trouble: {
            title: 'Update first',
            text: 'The games on this device are from a newer version of this app. They are all kept.',
            again: () => open(false),
          },
        });
      case 'invalid':
        throw new Error('The setup page made a game that is not allowed');
    }
  }

  /** The only way to end a game that is on, and it asks first. */
  function play() {
    if (!gameOn) return start(next, null);
    setWanted(next);
    pages.openDialog('end-game');
  }

  /** Settings that could not be saved. They stay until the page loads again, so that has to wait. */
  const unkept = useRef<Partial<Settings>>({});
  function change(changed: Partial<Settings>): boolean {
    setSettings((now) => ({ ...now, ...changed }));
    const all = { ...unkept.current, ...changed };
    const isKept = store.keep(all);
    unkept.current = isKept ? {} : all;
    return isKept;
  }

  /** Again, because another tab may have changed them. */
  const readSettings = () => setSettings({ ...store.read(), ...unkept.current });
  useEffect(() => {
    const again = () => document.hidden || readSettings();
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, []);

  const isIdle = useRef((): boolean => false);
  isIdle.current = () =>
    pages.place.page === 'start' &&
    !pages.place.dialog &&
    halt === null &&
    Object.keys(unkept.current).length === 0;

  useEffect(() => {
    const stop = pages.subscribe(setPlace);
    void open(false);
    // In this order: someone can come back and go to another page while the game is saved.
    onReady(async () => (await games.settled()) && isIdle.current());
    return stop;
  }, []);
  useEffect(() => {
    if (opened && !session && place.page === 'game') pages.enter('start');
  }, [opened, place]);
  // After drawing it, because a version that cannot show this has to go.
  useEffect(() => {
    if (!answer) return;
    updates?.report(VERSION, answer.status);
    // Only now, so that a version never has to wait for it before it is ready.
    games.bringTogether();
  }, [answer]);
  useEffect(() => updates?.watch(setUpdate), []);
  useEffect(watchLastInput, []);
  useEffect(() => speaker.choose(settings.sound), [settings.sound]);
  const shaking = useShaking({ isOn: settings.shake, inGame: place.page === 'game' });
  const colours = coloursOf(settings);
  useEffect(() => {
    document
      .querySelector('meta[name=theme-color]')
      ?.setAttribute('content', `${colours['--floor-top']}`);
    matchBars({ ink: `${colours['--ink']}`, behind: `${colours['--floor-top']}` });
  }, [settings.theme]);

  /** Only when everything is saved, and not for someone who went on to a game or another page in the meantime. */
  const useUpdate = async () => {
    const from = pages.place;
    if ((await games.settled()) && pages.place === from) updates?.useNext();
  };
  const news = (
    <NewVersion update={update} onUse={useUpdate} onAllow={() => updates?.askPermission()} />
  );
  const { ruler, scales, isLarge, classes } = useTextScale();

  const isHalted = halt !== null && (halt.at === null || halt.at === place);
  function page() {
    // The new version may be what puts this right.
    if (isHalted && halt.trouble) return <TroublePage {...halt.trouble} news={news} />;
    if (isHalted || !opened) return <Page hero={<p class="page-late">Opening your game</p>} />;
    switch (place.page) {
      case 'start':
        return (
          <Start
            skin={skin}
            next={next}
            gameOn={gameOn}
            note={opened.note ?? (isSafariTab() && !last ? HOME_SCREEN_FIRST : null)}
            news={news}
            onGoOn={() => open(true)}
            onPlay={play}
            onChange={changeNext}
            onSetup={() => pages.enter('setup')}
            onOpen={pages.open}
          />
        );
      case 'setup':
        return (
          <SetupPage
            skin={skin}
            next={next}
            isGameOn={gameOn !== null}
            onChange={changeNext}
            onBack={pages.back}
            onStart={play}
          />
        );
      case 'game':
        return (
          session && (
            <GameScreen
              key={opened.key}
              session={session}
              settings={settings}
              speaker={speaker}
              canShake={settings.shake && shaking.can === 'yes'}
              dialog={place.dialog}
              onDialog={pages.openDialog}
              onCloseDialog={pages.back}
              onOpen={pages.open}
              onReopen={() => open(true)}
              onLeave={() => pages.enter('start')}
              isNextChanged={changedSetup(settings.nextGame, last) !== null}
              onAgain={() => start(next, null)}
              onNew={() => pages.enter('setup')}
            />
          )
        );
      case 'settings':
        return (
          <SettingsPage
            settings={settings}
            next={next}
            isGameOn={gameOn !== null}
            speaker={speaker}
            shaking={shaking}
            onChange={change}
            onNext={changeNext}
            onBack={pages.back}
            onAbout={() => pages.open('about')}
          />
        );
      case 'guide':
        return <Guide skin={skin} onBack={pages.back} />;
      case 'statistics':
        return (
          <StatsPage
            skin={skin}
            read={games.finished}
            onBack={pages.back}
            onStart={() => pages.enter('setup')}
          />
        );
      case 'about':
        return (
          <AboutPage
            skin={skin}
            search={updates && <SearchVersion updates={updates} update={update} />}
            onBack={pages.back}
          />
        );
    }
  }

  return (
    <div
      class={`app look-${THEMES[settings.theme].look} ${classes}`}
      style={{ ...colours, '--text-scale': scales.text, '--em-scale': scales.em }}
    >
      <i class="text-ruler" ref={ruler} aria-hidden="true" />
      <LargeTextProvider value={isLarge}>{page()}</LargeTextProvider>
      {place.dialog === 'end-game' && wanted && gameOn && !isHalted && (
        <Dialog label="End the game that is on?" onClose={pages.back} isSheet>
          <h2>End the game that is on?</h2>
          <p>It is in round {roundOf(gameOn.state)}, and will not count.</p>
          <button type="button" class="button" onClick={() => open(true)}>
            Keep playing
          </button>
          <button
            type="button"
            class="button button-quiet"
            onClick={() => start(wanted, gameOn.id)}
          >
            End it and start new
          </button>
        </Dialog>
      )}
    </div>
  );
}

const TroublePage = ({ title, text, again, news }: Trouble & { news: ComponentChildren }) => (
  <Page
    hero={
      <div role="alert">
        <PageTitle>{title}</PageTitle>
        <p class="page-text">{text}</p>
      </div>
    }
  >
    {news}
    <PageButtons>
      <button type="button" class="button" onClick={again}>
        Try again
      </button>
    </PageButtons>
  </Page>
);
