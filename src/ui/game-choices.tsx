import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { BotLevel } from '../bots/index.ts';
import { BOT_LEVELS } from '../bots/index.ts';
import { MAX_PLAYERS } from '../game/index.ts';
import type { Seat, Setup } from '../session/index.ts';
import { Pick, Switch } from './controls.tsx';
import { LEVEL_NAMES } from './game/words.ts';
import './game-choices.css';
import { BotIcon, Icon } from './icons.tsx';
import type { Draft, DraftPlayer } from './setup.ts';
import {
  addPlayer,
  calledNames,
  canRemove,
  changePlayer,
  chooseYou,
  cleanName,
  draftOf,
  isFull,
  moveUp,
  removePlayer,
  setupOf,
  shownNames,
} from './setup.ts';

const LEVELS = BOT_LEVELS.map((level) => [level, LEVEL_NAMES[level]] as const);
const NOBODY = 'nobody';

/** The switch for saved rolls, the same on every page that has it. */
export const SaveUnusedRolls = (props: {
  isOn: boolean;
  /** Says that it does not change the game that is on. */
  isLater?: boolean;
  onChange: (isOn: boolean) => void;
}) => (
  <Switch
    name="Save unused rolls"
    hint={`Rolls you don't use are kept for later turns${props.isLater ? '. From the next game on' : ''}`}
    checked={props.isOn}
    onChange={props.onChange}
  />
);

type Props = {
  next: Setup;
  /** That game does not change, so this says what the choices are for. */
  isGameOn: boolean;
  /** At every change, because nothing else keeps it. */
  onChange: (next: Setup) => void;
};

/** Who plays the next game, in which order, and with which rules. */
export function GameChoices({ next, isGameOn, onChange }: Props) {
  /** With names as they are typed. `next` has what they will be, so an empty one would come back at once. */
  const [draft, setDraft] = useState(() => draftOf(next));
  const [said, setSaid] = useState('');
  const rows = useRef<HTMLUListElement>(null);
  /** Whose row gets the focus after a change that took away the button that had it. */
  const [focus, setFocus] = useState<{ key: number; on: 'up' | 'remove' } | null>(null);
  const names = shownNames(draft);
  const called = calledNames(draft);
  const { players, you } = draft;

  useLayoutEffect(() => {
    if (!focus) return;
    const row = rows.current?.querySelector(`[data-key="${focus.key}"]`);
    const target = row?.querySelector(`[data-does=${focus.on}]`) ?? row?.querySelector('input');
    (target as HTMLElement | null | undefined)?.focus();
  }, [focus]);

  useLayoutEffect(() => {
    // Our own changes come back here as they went out. Another one is from another tab.
    if (JSON.stringify(next) !== JSON.stringify(setupOf(draft))) setDraft(draftOf(next));
  }, [JSON.stringify(next)]);

  function change(changed: Draft) {
    setDraft(changed);
    onChange(setupOf(changed));
  }
  function add(kind: Seat['kind']) {
    if (isFull(draft)) return;
    const more = addPlayer(draft, kind);
    change(more);
    const most = isFull(more) ? `. ${MAX_PLAYERS} is the most` : '';
    setSaid(`${calledNames(more).at(-1)} added${most}`);
  }
  function remove(player: DraftPlayer, place: number) {
    const fewer = removePlayer(draft, player.key);
    change(fewer);
    setSaid(`${called[place]} removed`);
    const near = fewer.players[place] ?? fewer.players[place - 1];
    if (near) setFocus({ key: near.key, on: 'remove' });
  }
  function up(player: DraftPlayer, place: number) {
    change(moveUp(draft, player.key));
    setSaid(`${called[place]} is now number ${place}`);
    setFocus({ key: player.key, on: 'up' });
  }

  return (
    <>
      {isGameOn && (
        <p class="choices-hint">The game that is on stays as it is. This is for the next one.</p>
      )}
      <ul class="seats" ref={rows}>
        {players.map((player, place) => (
          <SeatRow
            key={player.key}
            player={player}
            place={place}
            name={names[place] ?? ''}
            called={called[place] ?? ''}
            canRemove={canRemove(draft, player)}
            onUp={() => up(player, place)}
            onRemove={() => remove(player, place)}
            onChange={(changed) => change(changePlayer(draft, player.key, changed))}
          />
        ))}
      </ul>
      <div class="seats-add">
        {(['bot', 'person'] as const).map((kind) => (
          <button key={kind} type="button" aria-disabled={isFull(draft)} onClick={() => add(kind)}>
            <Icon name="add" size={18} />
            Add a {kind}
          </button>
        ))}
      </div>
      <p class="choices-hint">
        Up to {MAX_PLAYERS} can play, with up to {MAX_PLAYERS - 1} bots. Each bot has its own level.
      </p>
      <div class="line">
        <span>
          Statistics for <small>Only their games count</small>
        </span>
        <Pick
          label="Statistics for"
          value={`${you ?? NOBODY}`}
          options={[
            ...players.flatMap((player, place) =>
              player.kind === 'person' ? [[`${player.key}`, names[place] ?? ''] as const] : [],
            ),
            [NOBODY, 'Nobody'],
          ]}
          onChange={(value) => change(chooseYou(draft, value === NOBODY ? null : Number(value)))}
        />
      </div>
      <SaveUnusedRolls
        isOn={draft.withSavedRolls}
        onChange={(withSavedRolls) => change({ ...draft, withSavedRolls })}
      />
      <p class="unseen" role="status">
        {said}
      </p>
    </>
  );
}

type RowProps = {
  player: DraftPlayer;
  place: number;
  /** What they are called, also without a name of their own. */
  name: string;
  /** The same, and for a bot that it is one. */
  called: string;
  canRemove: boolean;
  onUp: () => void;
  onRemove: () => void;
  onChange: (change: { name?: string; level?: BotLevel }) => void;
};

function SeatRow(props: RowProps) {
  const { player, place, name, called, canRemove, onUp, onRemove, onChange } = props;
  const isBot = player.kind === 'bot';
  return (
    <li class="seat" data-key={player.key}>
      {place > 0 ? (
        <button
          type="button"
          class="round-button"
          aria-label={`Move ${called} up`}
          data-does="up"
          onClick={onUp}
        >
          <Icon name="up" />
        </button>
      ) : (
        <span class="round-button" />
      )}
      {isBot && <BotIcon size={18} />}
      <input
        type="text"
        aria-label={`Name of ${isBot ? 'bot' : 'player'} ${place + 1}`}
        value={player.name}
        placeholder={name}
        autocomplete="off"
        enterkeyhint="done"
        onInput={(event) => onChange({ name: event.currentTarget.value })}
        // Not with `maxLength`, which counts characters, and cuts a letter that is made of several.
        onBlur={(event) => onChange({ name: cleanName(event.currentTarget.value) })}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      {isBot && (
        <Pick
          label={`Level of ${called}`}
          value={player.level}
          options={LEVELS}
          onChange={(level) => onChange({ level })}
        />
      )}
      {canRemove ? (
        <button
          type="button"
          class="round-button"
          aria-label={`Remove ${called}`}
          data-does="remove"
          onClick={onRemove}
        >
          <Icon name="remove" size={18} />
        </button>
      ) : (
        <span class="round-button" />
      )}
    </li>
  );
}
