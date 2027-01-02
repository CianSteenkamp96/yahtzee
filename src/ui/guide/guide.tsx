import type { ComponentChildren } from 'preact';
import type { Dice } from '../../game/index.ts';
import {
  EXTRA_YAHTZEE_POINTS,
  MAX_PLAYERS,
  REGULAR_ROLLS,
  ROWS,
  UPPER_BONUS,
  UPPER_BONUS_FROM,
} from '../../game/index.ts';
import type { DiceSkin } from '../dice/index.ts';
import { ROW_NAMES } from '../game/words.ts';
import { DiceRow, MenuPage } from '../page.tsx';
import {
  JOKER_DICE,
  JOKER_STEPS,
  jokerChoices,
  pointsFor,
  ROW_EXAMPLES,
  type RowExample,
} from './examples.ts';
import './guide.css';

const YAHTZEE: Dice = [6, 6, 6, 6, 6];

/** The rules in short. docs/rules.md has them all, and the numbers come from the rules engine. */
export function Guide({ skin, onBack }: { skin: DiceSkin; onBack: () => void }) {
  return (
    <MenuPage title="How to play" hero={<DiceRow dice={YAHTZEE} skin={skin} />} onBack={onBack}>
      <p class="lead">Fill all {ROWS.length} rows of your card. The highest total wins.</p>

      <h2>Your turn</h2>
      <ol class="steps">
        <li>
          <b>Roll</b> all five dice. You have {REGULAR_ROLLS} rolls.
        </li>
        <li>
          <b>Tap the dice you want to hold,</b> and roll the others. You can let go of them again.
        </li>
        <li>
          <b>Choose a row</b> after any roll. Each row can be used once. If the dice do not fit, it
          gets 0.
        </li>
      </ol>
      <Shown skin={skin} dice={[5, 5, 2, 5, 3]} held={[true, true, false, true, false]}>
        Three fives are held. The next roll throws the 2 and the 3.
      </Shown>

      <h2>The rows</h2>
      <ul class="examples">
        {ROW_EXAMPLES.map((example) => (
          <Example key={example.row} skin={skin} {...example} />
        ))}
      </ul>
      <p>
        <b>Upper bonus:</b> with {UPPER_BONUS_FROM} points or more in Ones to Sixes you get{' '}
        {UPPER_BONUS} on top.
      </p>
      <p>Five the same is no full house, except as a joker.</p>

      <h2>Another Yahtzee</h2>
      <p>
        <b>Extra Yahtzee:</b> if your Yahtzee row has {pointsFor('yahtzee', YAHTZEE)}, every next
        Yahtzee gives {EXTRA_YAHTZEE_POINTS} points on top. If it has 0, it does not.
      </p>
      <p>
        <b>Joker:</b> if your Yahtzee row is filled, also with 0, the next Yahtzee is a joker. It
        also fits rows that it would not fit otherwise. This is where it goes:
      </p>
      <Shown skin={skin} dice={JOKER_DICE}>
        A joker with fours
      </Shown>
      <ol class="steps">
        {JOKER_STEPS.map((step) => (
          <li key={step.when}>
            <b>{step.when}:</b> {step.goes}. <small>{saysChoices(jokerChoices(step))}</small>
          </li>
        ))}
      </ol>

      <h2>Saved rolls</h2>
      <p>
        Switch on <b>Save unused rolls</b> before a game, and it counts for everyone in it.
      </p>
      <ul class="points-list">
        <li>Rolls that you do not use in a turn are saved for you.</li>
        <li>
          After the {REGULAR_ROLLS} regular rolls of a turn you can use them, one at a time and as
          many as you have.
        </li>
        <li>There is no maximum. At the end they are worth nothing.</li>
      </ul>
      <Shown skin={skin} dice={[6, 6, 6, 6, 2]} held={[true, true, true, true, false]}>
        All {REGULAR_ROLLS} rolls are used. A saved roll throws the 2 once more.
      </Shown>

      <h2>The end</h2>
      <p>
        After {ROWS.length} rounds everything is added up. With the same highest total you share the
        win. Up to {MAX_PLAYERS} can play, or you alone.
      </p>

      <h2>Bots</h2>
      <p>
        They get the same fair dice as you, and do not know what comes. Easy misses chances, Medium
        thinks of this turn, and Hard plans the whole game.
      </p>
    </MenuPage>
  );
}

/** What each row gives, and only once if it is the same for all. */
function saysChoices(choices: ReturnType<typeof jokerChoices>): string {
  const [first] = choices;
  if (first && choices.length > 1 && choices.every(({ points }) => points === first.points)) {
    return `It gives ${first.points}`;
  }
  return choices.map(({ row, points }) => `${ROW_NAMES[row]} ${points}`).join(', ');
}

const Example = ({ name, needs, dice, row, skin }: RowExample & { skin: DiceSkin }) => (
  <li class="line">
    <span>
      <b>{name}</b> <small>{needs}</small>
    </span>
    <span class="unseen">{dice.join(', ')} gives</span>
    <DiceRow dice={dice} skin={skin} />
    <b class="example-points">{pointsFor(row, dice)}</b>
  </li>
);

type ShownProps = {
  skin: DiceSkin;
  dice: Dice;
  held?: readonly boolean[];
  children: ComponentChildren;
};
const Shown = ({ skin, dice, held = [], children }: ShownProps) => (
  <figure class="shown">
    <DiceRow dice={dice} skin={skin} held={held} />
    <figcaption>{children}</figcaption>
  </figure>
);
