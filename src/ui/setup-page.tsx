import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { BotLevel } from '../bots/index.ts';
import { BOT_LEVELS } from '../bots/index.ts';
import { MAX_PLAYERS } from '../game/index.ts';
import type { Seat, Setup } from '../session/index.ts';
import { Pick, Switch } from './controls.tsx';
import type { DiceSkin } from './dice/index.ts';
import { BotIcon, Icon } from './icons.tsx';
import { DiceRow, MenuPage, SOME_DICE } from './page.tsx';
import type { DraftPlayer } from './setup.ts';
import {
  addPlayer,
  calledNames,
  canRemove,
  changePlayer,
  cleanName,
  draftOf,
  isFull,
  moveUp,
  removePlayer,
  setupOf,
  shownNames,
} from './setup.ts';
import './setup-page.css';

const LEVEL_NAMES = { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as const;
const LEVELS = BOT_LEVELS.map((level) => [level, LEVEL_NAMES[level]] as const);
const NOBODY = 'nobody';

type Props = {
  skin: DiceSkin;
  last: Setup | null;
  onBack: () => void;
  onStart: (setup: Setup) => void;
};

/** Who plays, in which order, and with which rules. */
export function SetupPage({ skin, last, onBack, onStart }: Props) {
  const [draft, setDraft] = useState(() => draftOf(last));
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

  function add(kind: Seat['kind']) {
    if (isFull(draft)) return;
    const next = addPlayer(draft, kind);
    setDraft(next);
    const most = isFull(next) ? `. ${MAX_PLAYERS} is the most` : '';
    setSaid(`${calledNames(next).at(-1)} added${most}`);
  }
  function remove(player: DraftPlayer, place: number) {
    const next = removePlayer(draft, player.key);
    setDraft(next);
    setSaid(`${called[place]} removed`);
    const near = next.players[place] ?? next.players[place - 1];
    if (near) setFocus({ key: near.key, on: 'remove' });
  }
  function up(player: DraftPlayer, place: number) {
    setDraft(moveUp(draft, player.key));
    setSaid(`${called[place]} is now number ${place}`);
    setFocus({ key: player.key, on: 'up' });
  }

  return (
    <MenuPage
      title="New game"
      hero={<DiceRow dice={SOME_DICE} skin={skin} />}
      onBack={onBack}
      foot={
        <button type="button" class="button" onClick={() => onStart(setupOf(draft))}>
          Start
        </button>
      }
    >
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
            onChange={(change) => setDraft((old) => changePlayer(old, player.key, change))}
          />
        ))}
      </ul>
      <div class="seats-add">
        {(['person', 'bot'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            aria-label={`Add a ${kind}`}
            aria-disabled={isFull(draft)}
            onClick={() => add(kind)}
          >
            <Icon name="add" size={18} />
            {kind === 'person' ? 'Person' : 'Bot'}
          </button>
        ))}
      </div>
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
          onChange={(value) => setDraft({ ...draft, you: value === NOBODY ? null : Number(value) })}
        />
      </div>
      <Switch
        name="Saved rolls"
        hint="Keep unused rolls for later turns"
        checked={draft.withSavedRolls}
        onChange={(withSavedRolls) => setDraft({ ...draft, withSavedRolls })}
      />
      <p class="unseen" role="status">
        {said}
      </p>
    </MenuPage>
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
