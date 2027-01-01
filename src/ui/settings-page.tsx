import { useState } from 'preact/hooks';
import { Choice, Switch } from './controls.tsx';
import { DICE_COLOURS, DICE_MATERIALS, DiePicture } from './dice/index.ts';
import { Icon } from './icons.tsx';
import { DiceRow, LinkLine, MenuPage, SOME_DICE } from './page.tsx';
import type { Settings } from './settings.ts';
import { coloursOf, skinOf } from './settings.ts';
import './settings-page.css';
import type { ThemeId } from './themes.ts';
import { LOOK_NAMES, THEME_IDS, THEMES } from './themes.ts';

type Props = {
  settings: Settings;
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
export function SettingsPage({ settings, onChange, onBack, onAbout }: Props) {
  const [isKept, setIsKept] = useState(true);
  const change = (next: Partial<Settings>) => setIsKept(onChange(next));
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
  const settings = { theme: id, dice: 'theme', oneTap: false } as const;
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
