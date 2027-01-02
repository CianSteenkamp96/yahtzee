import { ROWS } from '../game/index.ts';
import type { SavedGame } from '../session/index.ts';
import { roundOf } from './game/words.ts';
import './other-game.css';
import { calledNames, draftOf, setupIn } from './setup.ts';

type Props = {
  /** It was set aside, and can go on again. */
  game: SavedGame;
  onGoOn: () => void;
};

/** On the start. Nothing ends: a game that is on changes places with this one. */
export function OtherGame({ game, onGoOn }: Props) {
  const names = calledNames(draftOf(setupIn(game)));
  return (
    <button type="button" class="button start-button other-game button-quiet" onClick={onGoOn}>
      Go on with another game{' '}
      <small>
        <span>{names.join(', ')}</span>{' '}
        <span>
          Round {roundOf(game.state)} of {ROWS.length}
        </span>
      </small>
    </button>
  );
}
