import { winners } from '../../game/index.ts';
import type { View } from '../../session/index.ts';
import { Icon } from '../icons.tsx';
import { Page, PageButtons, PageTitle } from '../page.tsx';
import { Celebration } from './celebration.tsx';
import { Scorecards } from './scorecards.tsx';
import type { Player } from './table.ts';
import { saysEnd } from './words.ts';

type Props = {
  view: View;
  players: readonly Player[];
  /** If it ended while someone watched. */
  justNow: boolean;
  isNextChanged: boolean;
  onAgain: () => void;
  onNew: () => void;
  onStatistics: () => void;
};

export function End(props: Props) {
  const { view, players, justNow, isNextChanged, onAgain, onNew, onStatistics } = props;
  const winning = winners(view.state);
  const { big, small } = saysEnd(view.seats, view.state, winning);
  const aPersonWins = winning.some((seat) => view.seats[seat]?.kind === 'person');
  return (
    <Page
      hero={
        <>
          <PageTitle>{big}</PageTitle>
          <p>{small}</p>
          {justNow && aPersonWins && <Celebration />}
        </>
      }
    >
      <Scorecards players={players} marked={players.length > 1 ? winning : []} />
      <PageButtons>
        <button type="button" class="button" onClick={onAgain}>
          {isNextChanged ? 'Play next game' : 'Same game again'}
        </button>
        <button type="button" class="button button-quiet" onClick={onNew}>
          New game
        </button>
        <button
          type="button"
          class="button button-quiet button-round"
          aria-label="Statistics"
          onClick={onStatistics}
        >
          <Icon name="chart" size={24} />
        </button>
      </PageButtons>
    </Page>
  );
}
