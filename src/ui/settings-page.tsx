import { useLayoutEffect, useState } from 'preact/hooks';
import { canVibrate, stopVibrating, vibrate } from '../platform/vibration.ts';
import { Choice, Switch } from './controls.tsx';
import {
  DICE_COLOURS,
  DICE_MATERIALS,
  DiePicture,
  pulseGap,
  ROLL_LENGTHS,
  rollMsOf,
  throwDice,
} from './dice/index.ts';
import { Icon } from './icons.tsx';
import { DiceRow, LinkLine, MenuPage, SOME_DICE } from './page.tsx';
import type { Settings } from './settings.ts';
import { coloursOf, skinOf } from './settings.ts';
import './settings-page.css';
import { SOUND_NAMES, SOUNDS, type Speaker } from './sounds/index.ts';
import type { ThemeId } from './themes.ts';
import { LOOK_NAMES, THEME_IDS, THEMES } from './themes.ts';
import type { Shaking } from './use-shaking.ts';

type Props = {
  settings: Settings;
  speaker: Speaker;
  shaking: Shaking;
  /** `false` if it cannot be kept. */
  onChange: (change: Partial<Settings>) => boolean;
  onBack: () => void;
  onAbout: () => void;
};

const capital = (word: string) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
const LOOKS = Object.entries(LOOK_NAMES)
  .map(([look, name]) => ({ name, themes: THEME_IDS.filter((id) => THEMES[id].look === look) }))
  .filter(({ themes }) => themes.length > 0);

/** Everything shows at once what it does: the whole page has the theme, and real dice on top. */
export function SettingsPage(props: Props) {
  const { settings, speaker, shaking, onChange, onBack, onAbout } = props;
  const [isKept, setIsKept] = useState(true);
  const change = (next: Partial<Settings>) => setIsKept(onChange(next));
  const stop = () => {
    speaker.stop();
    stopVibrating();
  };
  // A plain effect would stop only after the next page is drawn.
  useLayoutEffect(() => stop, []);
  /** Lets someone hear and feel a throw of five dice as it is in a game with this choice. */
  function play({ roll = settings.roll, sound = settings.sound, heard = true, felt = false }) {
    stop();
    const rollMs = rollMsOf(roll);
    const { hits } = throwDice(
      SOME_DICE.map(() => true),
      rollMs,
    );
    if (heard) speaker.hear(sound, hits);
    if (felt) vibrate(hits, pulseGap(rollMs));
  }
  const skin = skinOf(settings);
  const follows = settings.dice === 'theme';
  const look = `${capital(skin.colour)} and ${skin.material}`;
  return (
    <MenuPage
      title="Settings"
      hero={<DiceRow dice={SOME_DICE} skin={skin} held={[true]} />}
      showsHero
      onBack={onBack}
    >
      {!isKept && (
        <p class="settings-problem" role="alert">
          This cannot be saved. It stays until you close the app.
        </p>
      )}
      {LOOKS.map(({ name, themes }) => (
        <fieldset key={name}>
          <legend>{name}</legend>
          <div class="themes">
            {themes.map((id) => (
              <Choice
                key={id}
                group="theme"
                class="theme"
                label={`${capital(id)}, ${name}`}
                checked={id === settings.theme}
                onChoose={() => change({ theme: id })}
              >
                <ThemePicture id={id} />
                {capital(id)}
              </Choice>
            ))}
          </div>
        </fieldset>
      ))}
      <fieldset>
        <legend>Dice</legend>
        <Switch
          name="Follow the theme"
          hint={follows ? `${look}, as in ${capital(settings.theme)}` : `${look}, in every theme`}
          checked={follows}
          onChange={(follow) => change({ dice: follow ? 'theme' : skin })}
        />
        <div class="dice-choices">
          {DICE_COLOURS.map((colour) => (
            <Choice
              key={colour}
              group="colour"
              class="dice-choice"
              label={capital(colour)}
              checked={colour === skin.colour}
              onChoose={() => change({ dice: { ...skin, colour } })}
            >
              <DiePicture value={5} skin={{ ...skin, colour }} />
            </Choice>
          ))}
        </div>
        <div class="dice-choices dice-materials">
          {DICE_MATERIALS.map((material) => (
            <Choice
              key={material}
              group="material"
              class="dice-choice"
              label={capital(material)}
              checked={material === skin.material}
              onChoose={() => change({ dice: { ...skin, material } })}
            >
              <DiePicture value={5} skin={{ ...skin, material }} />
              {capital(material)}
            </Choice>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Sound of the dice</legend>
        <div class="sounds">
          {SOUNDS.map((sound) => (
            <Choice
              key={sound}
              group="sound"
              class="sound"
              label={SOUND_NAMES[sound]}
              checked={sound === settings.sound}
              onTap={() => play({ sound })}
              onChoose={() => change({ sound })}
            >
              {SOUND_NAMES[sound]}
            </Choice>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>How long the dice roll</legend>
        <div class="sounds">
          {ROLL_LENGTHS.map((roll) => (
            <Choice
              key={roll}
              group="roll"
              class="sound"
              label={capital(roll)}
              checked={roll === settings.roll}
              onTap={() => play({ roll, felt: settings.vibrate })}
              onChoose={() => change({ roll })}
            >
              {capital(roll)}
            </Choice>
          ))}
        </div>
      </fieldset>
      {(canVibrate() || shaking.can) && (
        <fieldset>
          <legend>Your phone</legend>
          {canVibrate() && (
            <Switch
              name="Vibrate"
              hint="When you throw, not for bots"
              checked={settings.vibrate}
              onChange={(isOn) => {
                if (isOn) play({ heard: false, felt: true });
                else stop();
                change({ vibrate: isOn });
              }}
            />
          )}
          {shaking.can && (
            <Switch
              name="Shake to roll"
              hint="Never uses a saved roll"
              checked={settings.shake}
              onChange={(isOn) => {
                if (isOn) shaking.ask();
                change({ shake: isOn });
              }}
            />
          )}
          {shaking.can === 'no' && settings.shake && (
            <p class="settings-problem" role="alert">
              Shaking does not work, because motion is not allowed. Close this app, open it again
              and choose Allow, or allow motion sensors in the settings of your browser.
            </p>
          )}
        </fieldset>
      )}
      <fieldset>
        <legend>Scoring</legend>
        <Switch
          name="Score with one tap"
          hint={settings.oneTap ? 'Tap a row, and it is scored' : 'Tap a row, then the big button'}
          checked={settings.oneTap}
          onChange={(oneTap) => change({ oneTap })}
        />
        <p class="taps" aria-hidden="true">
          <span>
            Fives <i>15</i>
          </span>
          {!settings.oneTap && (
            <>
              <Icon name="next" size={16} />
              <b class="taps-button">Score 15</b>
            </>
          )}
          <Icon name="next" size={16} />
          <span>
            Fives <b>15</b>
          </span>
        </p>
      </fieldset>
      <LinkLine name="About" onClick={onAbout} />
    </MenuPage>
  );
}

/** A small game screen in the colours and with the dice of a theme. */
const ThemePicture = ({ id }: { id: ThemeId }) => {
  const settings = { theme: id, dice: 'theme' } as const;
  return (
    <span
      class={`theme-picture theme-picture-${THEMES[id].look}`}
      style={coloursOf(settings)}
      aria-hidden="true"
    >
      <i />
      <i />
      <span>
        <DiePicture value={5} skin={skinOf(settings)} angle={-8} />
      </span>
    </span>
  );
};
