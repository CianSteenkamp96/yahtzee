import { useEffect, useMemo, useRef } from 'preact/hooks';
import { stopVibrating, vibrate } from '../../platform/vibration.ts';
import type { Session } from '../../session/index.ts';
import { Dialog } from '../dialog.tsx';
import type { Hit } from '../dice/index.ts';
import { IN_A_ROW, pulseGap } from '../dice/index.ts';
import { loungeGround } from '../lounge/lie.ts';
import { Lounge } from '../lounge/lounge.tsx';
import { PageButtons } from '../page.tsx';
import type { DialogId } from '../pages.ts';
import type { Settings } from '../settings.ts';
import { skinOf } from '../settings.ts';
import type { Speaker } from '../sounds/index.ts';
import { studioGround } from '../studio/ground.ts';
import { Studio } from '../studio/studio.tsx';
import { THEMES } from '../themes.ts';
import { useScreen } from '../use-screen.ts';
import { End } from './end.tsx';
import { Menu } from './menu.tsx';
import { Scorecards } from './scorecards.tsx';
import { useDiceInView } from './use-dice-in-view.ts';
import { type Options, useGame } from './use-game.ts';

/** Each look, and what its dice land on. */
const LOOKS = {
  studio: { Look: Studio, groundOf: studioGround },
  lounge: { Look: Lounge, groundOf: loungeGround },
};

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
  /** If the next game is not the same one again. */
  isNextChanged: boolean;
  /** Starts the next game. */
  onAgain: () => void;
  /** To choose who plays after this game. */
  onNew: () => void;
};

/** A game from the first roll to the end. Give it a `key` for each session. */
export function GameScreen(props: Props) {
  const { session, settings, dialog, onDialog, onCloseDialog, onReopen } = props;
  const { Look, groundOf } = LOOKS[THEMES[settings.theme].look];
  const diceRef = useRef<HTMLDivElement>(null);
  const game = useGame(session, {
    oneTap: settings.oneTap,
    onReopen,
    feel: useFeel(props.speaker, settings.vibrate),
    shake: props.canShake,
    isCovered: dialog !== null,
    rollLength: settings.rollLength,
    groundOf: (roll) => (diceRef.current ? groundOf({ roll, dice: diceRef.current }) : IN_A_ROW),
  });
  const { view, table, said } = game;
  const isPerson = view.seats[table.player.seat]?.kind === 'person';
  useDiceInView(diceRef, isPerson ? `${table.player.seat} ${table.round}` : null, game.rolls);
  const isOver = view.state.turn === null && view.scoredBy === null;
  useScreen(view, !isOver);
  return (
    <>
      {isOver ? (
        <End
          view={view}
          players={table.players}
          justNow={game.hasPlayed}
          isNextChanged={props.isNextChanged}
          onAgain={props.onAgain}
          onNew={props.onNew}
          onStatistics={() => props.onOpen('statistics')}
        />
      ) : (
        <Look
          table={table}
          skin={skinOf(settings)}
          moves={game.moves}
          diceRef={diceRef}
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
      start(hits: readonly Hit[], isByPerson: boolean, rollMs: number) {
        speaker.throw(hits);
        if (vibrates && isByPerson) vibrate(hits, pulseGap(rollMs));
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
