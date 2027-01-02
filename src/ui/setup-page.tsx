import type { Setup } from '../session/index.ts';
import type { DiceSkin } from './dice/index.ts';
import { GameChoices } from './game-choices.tsx';
import { DiceRow, MenuPage, SOME_DICE } from './page.tsx';

type Props = {
  skin: DiceSkin;
  next: Setup;
  isGameOn: boolean;
  onChange: (next: Setup) => void;
  onBack: () => void;
  onStart: () => void;
};

/** The next game, and the button that starts it. What changes here is kept, also without starting. */
export const SetupPage = ({ skin, next, isGameOn, onChange, onBack, onStart }: Props) => (
  <MenuPage
    title="New game"
    hero={<DiceRow dice={SOME_DICE} skin={skin} />}
    onBack={onBack}
    foot={
      <button type="button" class="button" onClick={onStart}>
        Start
      </button>
    }
  >
    <GameChoices next={next} isGameOn={isGameOn} onChange={onChange} />
  </MenuPage>
);
