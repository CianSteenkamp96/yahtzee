import { Dialog } from '../dialog.tsx';
import { LinkLine } from '../page.tsx';

type Props = {
  onClose: () => void;
  onCards: () => void;
  onOpen: (page: 'settings' | 'guide') => void;
  onLeave: () => void;
};

/** What you can do in a game besides playing. Nothing here ends it. */
export const Menu = ({ onClose, onCards, onOpen, onLeave }: Props) => (
  <Dialog label="Menu" onClose={onClose} isSheet>
    <LinkLine name="All scorecards" onClick={onCards} />
    <LinkLine name="Settings" onClick={() => onOpen('settings')} />
    <LinkLine name="How to play" onClick={() => onOpen('guide')} />
    <LinkLine name="To the start" hint="Your game stays here" onClick={onLeave} />
    <button type="button" class="button" onClick={onClose}>
      Back to the game
    </button>
  </Dialog>
);
