import { APP_NAME } from './app-name.ts';
import './about.css';
import type { DiceSkin } from './dice/index.ts';
import { DiceRow, MenuPage, SOME_DICE } from './page.tsx';

const { version, credits } = __ABOUT__;

export const AboutPage = ({ skin, onBack }: { skin: DiceSkin; onBack: () => void }) => (
  <MenuPage title="About" hero={<DiceRow dice={SOME_DICE} skin={skin} />} onBack={onBack}>
    <p class="lead">
      {APP_NAME} for friends. Version {version}
    </p>
    <p>
      Yahtzee is a trademark of Hasbro. This app has nothing to do with Hasbro: they did not make
      it, pay for it or approve it.
    </p>
    <h2>Made with</h2>
    {credits.map(({ name, licence, text }) =>
      text ? (
        <details key={name} class="licence">
          <summary class="line credit">
            <span>{name}</span> <small>{licence}</small>
          </summary>
          <pre>{text}</pre>
        </details>
      ) : (
        <p key={name} class="line credit">
          <span>{name}</span> <small>{licence}</small>
        </p>
      ),
    )}
  </MenuPage>
);
