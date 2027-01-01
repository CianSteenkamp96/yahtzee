import { useEffect, useRef } from 'preact/hooks';
import { winners } from '../../game/index.ts';
import type { View } from '../../session/index.ts';
import { Page, PageButtons } from '../page.tsx';
import { Celebration } from './celebration.tsx';
import { Scorecards } from './scorecards.tsx';
import type { Player } from './table.ts';
import { saysEnd } from './words.ts';

type Props = {
  view: View;
  players: readonly Player[];
  /** If it ended while someone watched. */
  justNow: boolean;
  onAgain: () => void;
  onNew: () => void;
};

export function End({ view, players, justNow, onAgain, onNew }: Props) {
  const winning = winners(view.state);
  const { big, small } = saysEnd(view.seats, view.state, winning);
  const aPersonWins = winning.some((seat) => view.seats[seat]?.kind === 'person');
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <Page
      hero={
        <>
          <h1 class="page-title" tabIndex={-1} ref={title}>
            {big}
          </h1>
          <p>{small}</p>
          {justNow && aPersonWins && <Celebration />}
        </>
      }
    >
      <Scorecards players={players} marked={players.length > 1 ? winning : []} />
      <PageButtons>
        <button type="button" class="button" onClick={onAgain}>
          Same game again
        </button>
        <button type="button" class="button button-quiet" onClick={onNew}>
          New game
        </button>
      </PageButtons>
    </Page>
  );
}
