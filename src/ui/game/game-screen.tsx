import { useEffect, useRef, useState } from 'preact/hooks';
import type { Session, Setup } from '../../session/index.ts';
import { Lounge } from '../lounge/lounge.tsx';
import { PageButtons } from '../page.tsx';
import type { Settings } from '../settings.ts';
import { skinOf } from '../settings.ts';
import { Studio } from '../studio/studio.tsx';
import { THEMES } from '../themes.ts';
import { End } from './end.tsx';
import { Scorecards } from './scorecards.tsx';
import { useGame } from './use-game.ts';

const LOOKS = { studio: Studio, lounge: Lounge };

type Props = {
  session: Session;
  settings: Settings;
  /** Opens the game again that went on in another tab. */
  onReopen: () => void;
  /** To the start, where a game that is on can go on. */
  onLeave: () => void;
  onAgain: (setup: Setup) => void;
};

/** A game from the first roll to the end. Give it a `key` for each session. */
export function GameScreen({ session, settings, onReopen, onLeave, onAgain }: Props) {
  const game = useGame(session, { oneTap: settings.oneTap, onReopen });
  const { view, table, said } = game;
  const [showsCards, setShowsCards] = useState(false);
  const openCards = () => setShowsCards(true);
  const Look = LOOKS[THEMES[settings.theme].look];
  const isOver = view.state.turn === null && view.scoredBy === null;
  return (
    <>
      {isOver ? (
        <End
          view={view}
          players={table.players}
          justNow={game.hasPlayed}
          onAgain={() => {
            const { seats, you, state } = view;
            onAgain({ seats, you, withSavedRolls: state.withSavedRolls });
          }}
          onNew={onLeave}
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
          onCards={openCards}
          onMenu={openCards}
        />
      )}
      {showsCards && !isOver && (
        <Dialog onClose={() => setShowsCards(false)}>
          <Scorecards players={table.players} marked={[table.player.seat]} />
          <PageButtons>
            <button type="button" class="button" onClick={() => setShowsCards(false)}>
              Back to the game
            </button>
            <button type="button" class="button button-quiet" onClick={onLeave}>
              New game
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

function Dialog(props: { onClose: () => void; children: preact.ComponentChildren }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} class="dialog" aria-label="All scorecards" onClose={props.onClose}>
      {props.children}
    </dialog>
  );
}
