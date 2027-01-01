/** A page for developers: every kind of dice on every floor, and throws with a chosen result. */
import { type CSSProperties, render } from 'preact';
import { useState } from 'preact/hooks';
import type { Die } from '../src/game/index.ts';
import { fairDie } from '../src/game/index.ts';
import {
  DICE_COLOURS,
  DICE_MATERIALS,
  type DiceSkin,
  DieView,
  ROLL_LENGTHS,
  ROLL_MS,
  useThrow,
} from '../src/ui/dice/index.ts';
import { THEMES, type Theme, type ThemeId } from '../src/ui/themes.ts';
import './dice.css';

const rollDie = fairDie(() => crypto.getRandomValues(new Uint8Array(1))[0] ?? 0);

const wanted = new URLSearchParams(location.search);
/** `?roll=long` for dice that roll long. */
const rollMs = ROLL_MS[ROLL_LENGTHS.find((name) => name === wanted.get('roll')) ?? 'short'];
const THEME_IDS = Object.keys(THEMES) as ThemeId[];
const NUMBERS = [1, 2, 3, 4, 5, 6] as const;
/** Two of them nearly touch, to see that no shadow falls on a die. */
const PLACES = [
  { left: '126px', top: '30px', angle: -18 },
  { left: '206px', top: '88px', angle: 24 },
  { left: '136px', top: '122px', angle: 11 },
  { left: '42px', top: '132px', angle: -32 },
  { left: '164px', top: '212px', angle: 40 },
];

const colours = ({ shadow, mark }: Theme, size: number) =>
  ({ '--die-shadow': shadow, '--die-mark': mark, '--die-size': `${size}px` }) as CSSProperties;

function Choice<T extends string>(props: {
  name: string;
  from: readonly T[];
  value: T;
  onChoose: (value: T) => void;
}) {
  return (
    <select
      aria-label={props.name}
      value={props.value}
      onChange={(event) => props.onChoose(event.currentTarget.value as T)}
    >
      {props.from.map((name) => (
        <option key={name}>{name}</option>
      ))}
    </select>
  );
}

type Table = { roll: number; dice: readonly (Die | null)[]; held: readonly boolean[] };

function Throws() {
  const [themeId, setThemeId] = useState((wanted.get('theme') ?? 'ember') as ThemeId);
  const theme: Theme = THEMES[themeId];
  const [skin, setSkin] = useState<DiceSkin>(theme.dice);
  const [mounted, setMounted] = useState(0);
  const [table, setTable] = useState<Table>({
    roll: 0,
    dice: [1, 2, 3, 4, 5],
    held: [false, false, false, false, false],
  });
  const { roll, dice, held } = table;
  const { moves, throwing, finish } = useThrow({
    roll,
    thrown: held.map((isHeld) => !isHeld),
    rollMs,
  });

  const throwDice = (next: () => Die | null) =>
    setTable({ ...table, roll: roll + 1, dice: dice.map((die, i) => (held[i] ? die : next())) });
  const views = (places?: typeof PLACES) =>
    dice.map((value, index) => {
      const { left, top, angle } = places?.[index] ?? {};
      const view = (
        <DieView
          key={`${mounted} ${index}`}
          index={index}
          value={value}
          held={held[index] ?? false}
          skin={skin}
          angle={angle ?? 0}
          move={moves[index]}
          onTap={
            value
              ? () => setTable({ ...table, held: held.map((h, i) => (i === index ? !h : h)) })
              : undefined
          }
        />
      );
      return places ? (
        <div key={`${mounted} ${index}`} style={{ position: 'absolute', left, top }}>
          {view}
        </div>
      ) : (
        view
      );
    });

  return (
    <section>
      <div class="bar">
        <Choice name="Theme" from={THEME_IDS} value={themeId} onChoose={setThemeId} />
        <Choice
          name="Colour"
          from={DICE_COLOURS}
          value={skin.colour}
          onChoose={(colour) => setSkin({ ...skin, colour })}
        />
        <Choice
          name="Material"
          from={DICE_MATERIALS}
          value={skin.material}
          onChoose={(material) => setSkin({ ...skin, material })}
        />
        <button type="button" onClick={() => throwDice(rollDie)}>
          Roll
        </button>
        {NUMBERS.map((die) => (
          <button key={die} type="button" onClick={() => throwDice(() => die)}>
            Roll {die}
          </button>
        ))}
        <button type="button" onClick={() => throwDice(() => null)}>
          Roll blank
        </button>
        <button type="button" onClick={finish}>
          Finish
        </button>
        <button
          type="button"
          onClick={() =>
            setTable({ ...table, dice: dice.map(() => null), held: held.map(() => false) })
          }
        >
          New turn
        </button>
        <button type="button" onClick={() => setMounted(mounted + 1)}>
          Mount again
        </button>
        <output>{throwing ? 'throwing' : 'still'}</output>
      </div>
      <div
        class="row"
        style={{
          ...colours(theme, Number(wanted.get('size') ?? 86)),
          background: `linear-gradient(${theme.floor.join()})`,
        }}
      >
        {views()}
      </div>
      <div class="around">
        <div
          class="tray"
          style={{
            ...colours(theme, 66),
            background: `radial-gradient(circle at 55% 65%, ${theme.floor[0]}, ${theme.floor[1]} 78%)`,
          }}
        >
          {views(PLACES)}
        </div>
      </div>
    </section>
  );
}

/** Every colour and material, on the lightest and the darkest part of one floor. */
function All({ id }: { id: ThemeId }) {
  const theme: Theme = THEMES[id];
  const value = Number(wanted.get('value') ?? 5) as Die;
  return (
    <section aria-label={id}>
      <h2>{id}</h2>
      <div class="floors">
        {theme.floor.map((background) => (
          <div
            key={background}
            class="all"
            style={{ ...colours(theme, Number(wanted.get('size') ?? 50)), background }}
          >
            {DICE_MATERIALS.flatMap((material) =>
              DICE_COLOURS.map((colour, index) => (
                <div key={`${colour} ${material}`} title={`${colour} ${material}`}>
                  <DieView index={index} value={value} held={false} skin={{ colour, material }} />
                </div>
              )),
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

render(
  <main>
    {!wanted.has('value') && <Throws />}
    {THEME_IDS.filter((id) => !wanted.has('theme') || id === wanted.get('theme')).map((id) => (
      <All key={id} id={id} />
    ))}
  </main>,
  document.getElementById('app') as HTMLElement,
);
