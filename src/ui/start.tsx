import { useState } from 'preact/hooks';
import type { BotLevel } from '../bots/index.ts';
import { BOT_LEVELS } from '../bots/index.ts';
import { MAX_PLAYERS } from '../game/index.ts';
import type { Setup } from '../session/index.ts';
import type { DiceSkin } from './dice/index.ts';
import { DieView } from './dice/index.ts';
import { Page, PageButtons } from './page.tsx';
import { setupFor } from './setup.ts';
import './start.css';

type Props = {
  skin: DiceSkin;
  /** What to know first, such as about a game that cannot be opened. */
  note: string | null;
  onStart: (setup: Setup) => void;
  /** Only when a game is on. */
  onGoOn: (() => void) | null;
};

const DICE = [
  { value: 5, angle: -9 },
  { value: 3, angle: 6 },
  { value: 6, angle: -4 },
  { value: 2, angle: 10 },
  { value: 4, angle: -6 },
] as const;
const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as const;

/** The least that starts a game. Issue #8 replaces it. */
export function Start({ skin, note, onStart, onGoOn }: Props) {
  const [people, setPeople] = useState(1);
  const [bots, setBots] = useState(1);
  const [level, setLevel] = useState<BotLevel>('medium');
  const [withSavedRolls, setWithSavedRolls] = useState(false);
  const isFull = people + bots >= MAX_PLAYERS;
  return (
    <Page
      hero={
        <>
          <h1 class="page-title start-title">Yahtzee</h1>
          <div class="start-dice" aria-hidden="true" inert>
            {DICE.map((die, index) => (
              <DieView key={die.value} index={index} held={false} skin={skin} {...die} />
            ))}
          </div>
        </>
      }
    >
      <form
        class="start-form"
        onSubmit={(event) => {
          event.preventDefault();
          onStart(setupFor({ people, bots, level, withSavedRolls }));
        }}
      >
        <Count
          name="People on this device"
          one="person"
          value={people}
          least={1}
          isFull={isFull}
          onChange={setPeople}
        />
        <Count name="Bots" one="bot" value={bots} least={0} isFull={isFull} onChange={setBots} />
        {bots > 0 && (
          <div class="start-line">
            <span id="level">Level</span>
            <fieldset class="start-levels" aria-labelledby="level">
              {BOT_LEVELS.map((each) => (
                <label key={each}>
                  <input
                    type="radio"
                    name="level"
                    checked={each === level}
                    onChange={() => setLevel(each)}
                  />
                  <span>{LEVEL_NAMES[each]}</span>
                </label>
              ))}
            </fieldset>
          </div>
        )}
        <label class="start-line">
          <span>
            Saved rolls <small>Keep unused rolls for later turns</small>
          </span>
          <span class="start-switch">
            <input
              type="checkbox"
              checked={withSavedRolls}
              onChange={(event) => setWithSavedRolls(event.currentTarget.checked)}
            />
            <span />
          </span>
        </label>
        <PageButtons>
          {onGoOn && (
            <button type="button" class="button" onClick={onGoOn}>
              Go on
            </button>
          )}
          <button type="submit" class={onGoOn ? 'button button-quiet' : 'button'}>
            {onGoOn ? 'Start new' : 'Start'}
          </button>
        </PageButtons>
      </form>
      {onGoOn && <p class="start-note">A game is on. Starting a new one ends it.</p>}
      {note && <p class="start-note">{note}</p>}
    </Page>
  );
}

function Count(props: {
  name: string;
  one: string;
  value: number;
  least: number;
  isFull: boolean;
  onChange: (value: number) => void;
}) {
  const { name, one, value, least, isFull, onChange } = props;
  return (
    <div class="start-line">
      <span>{name}</span>
      <span class="start-count">
        <button
          type="button"
          aria-label={`One ${one} less`}
          aria-disabled={value <= least}
          onClick={() => value > least && onChange(value - 1)}
        >
          −
        </button>
        <b aria-live="polite">{value}</b>
        <button
          type="button"
          aria-label={`One ${one} more`}
          aria-disabled={isFull}
          onClick={() => !isFull && onChange(value + 1)}
        >
          +
        </button>
      </span>
    </div>
  );
}
