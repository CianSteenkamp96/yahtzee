import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { worksOffline } from '../platform/updates.ts';
import { APP_NAME } from './app-name.ts';
import './about.css';
import type { DiceSkin } from './dice/index.ts';
import { DiceRow, MenuPage, SOME_DICE } from './page.tsx';

const { version, credits, texts } = __ABOUT__;
/** Of this page. Only here, so that what About says and what the app tells Android is the same. */
export const VERSION = version;

type Props = {
  skin: DiceSkin;
  /** In the Android app: the button to look for a new version. */
  search: ComponentChildren;
  onBack: () => void;
};

export const AboutPage = ({ skin, search, onBack }: Props) => (
  <MenuPage title="About" hero={<DiceRow dice={SOME_DICE} skin={skin} />} onBack={onBack}>
    <p class="lead">
      {APP_NAME} for friends. Version {version}
    </p>
    {search}
    <Connection />
    <p>
      Yahtzee is a trademark of Hasbro. This app has nothing to do with Hasbro: they did not make
      it, pay for it or approve it.
    </p>
    <h2>Made with</h2>
    {credits.map(({ name, licence, text }) =>
      text !== null ? (
        <details key={name} class="licence">
          <summary class="line credit">
            <span>{name}</span> <small>{licence}</small>
          </summary>
          <pre>{texts[text]}</pre>
        </details>
      ) : (
        <p key={name} class="line credit">
          <span>{name}</span> <small>{licence}</small>
        </p>
      ),
    )}
  </MenuPage>
);

/** So nobody finds out in a train. It is empty until we know. */
function Connection() {
  const [works, setWorks] = useState<boolean | null>(null);
  useEffect(() => void worksOffline().then(setWorks), []);
  const text = works ? 'Works without a connection.' : 'Needs a connection for now.';
  return <p>{works === null ? '\u00a0' : text}</p>;
}
