import { useEffect, useMemo } from 'preact/hooks';
import { stopVibrating, vibrate } from '../../platform/vibration.ts';
import type { Session, Setup } from '../../session/index.ts';
import { Dialog } from '../dialog.tsx';
import type { Hit } from '../dice/index.ts';
import { Lounge } from '../lounge/lounge.tsx';
import { PageButtons } from '../page.tsx';
import type { DialogId } from '../pages.ts';
import type { Settings } from '../settings.ts';
import { skinOf } from '../settings.ts';
import { setupIn } from '../setup.ts';
import type { Speaker } from '../sounds/index.ts';
import { Studio } from '../studio/studio.tsx';
import { THEMES } from '../themes.ts';
import { useScreen } from '../use-screen.ts';
import { End } from './end.tsx';
import { Menu } from './menu.tsx';
import { Scorecards } from './scorecards.tsx';
import { type Options, useGame } from './use-game.ts';

const LOOKS = { studio: Studio, lounge: Lounge };

type Props = {
  session: Session;
  settings: Settings;
  speaker: Speaker;
  /** If shaking is on and allowed. */
  canShake: boolean;
  dialog: DialogId | null;
  onDialog: (dialog: DialogId) => void;
  onCloseDialog: () => void;
  onOpen: (page: 'statistics' | 'settings' | 'guide') => void;
  /** Opens the game again that went on in another tab. */
  onReopen: () => void;
  /** To the start, where a game that is on can go on. */
  onLeave: () => void;
  onAgain: (setup: Setup) => void;
  /** To choose who plays after this game. */
  onNew: () => void;
};

/** A game from the first roll to the end. Give it a `key` for each session. */
export function GameScreen(props: Props) {
  const { session, settings, dialog, onDialog, onCloseDialog, onReopen } = props;
  const game = useGame(session, {
    oneTap: settings.oneTap,
    onReopen,
    feel: useFeel(props.speaker, settings.vibrate),
    shake: props.canShake,
    isCovered: dialog !== null,
  });
  const { view, table, said } = game;
  const Look = LOOKS[THEMES[settings.theme].look];
  const isOver = view.state.turn === null && view.scoredBy === null;
  useScreen(view, !isOver);
  return (
    <>
      {isOver ? (
        <End
          view={view}
          players={table.players}
          justNow={game.hasPlayed}
          onAgain={() => props.onAgain(setupIn(view))}
          onNew={props.onNew}
          onStatistics={() => props.onOpen('statistics')}
        />
      ) : (
        <Look
          table={table}
          skin={skinOf(settings)}
          moves={game.moves}
          celebrating={game.celebrating}
          onDie={game.onDie}
          onRow={game.onRow}
          onButton={game.onButton}
          onHurry={game.onHurry}
          onCards={() => onDialog('cards')}
          onMenu={() => onDialog('menu')}
        />
      )}
      {dialog === 'menu' && !isOver && (
        <Menu
          onClose={onCloseDialog}
          onCards={() => onDialog('cards')}
          onOpen={props.onOpen}
          onLeave={props.onLeave}
        />
      )}
      {dialog === 'cards' && !isOver && (
        <Dialog label="All scorecards" onClose={onCloseDialog}>
          <Scorecards players={table.players} marked={[table.player.seat]} />
          <PageButtons>
            <button type="button" class="button" onClick={onCloseDialog}>
              Back to the game
            </button>
          </PageButtons>
        </Dialog>
      )}
      <p class="unseen" role="status">
        <span key={said.count}>{said.text}</span>
      </p>
    </>
  );
}

/** Everyone hears a throw. Only who throws feels it: three bots would buzz in your hand all the time. */
function useFeel(speaker: Speaker, vibrates: boolean): Options['feel'] {
  const feel = useMemo(
    () => ({
      start(hits: readonly Hit[], isByPerson: boolean) {
        speaker.throw(hits);
        if (vibrates && isByPerson) vibrate(hits);
      },
      stop() {
        speaker.stop();
        stopVibrating();
      },
    }),
    [speaker, vibrates],
  );
  useEffect(() => {
    const look = () => {
      if (document.hidden) feel.stop();
    };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [feel]);
  return feel;
}
