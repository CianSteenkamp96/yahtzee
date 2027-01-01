import '@fontsource-variable/geist';
import '@fontsource-variable/outfit';
import { render } from 'preact';
import { gamesOnThisDevice } from '../session/index.ts';
import { App } from './app.tsx';
import './main.css';
import { settingsIn } from './settings-store.ts';
import { speakerOnThisDevice } from './sounds/index.ts';

render(
  <App
    games={gamesOnThisDevice()}
    store={settingsIn(() => localStorage)}
    speaker={speakerOnThisDevice()}
  />,
  document.getElementById('app') as HTMLElement,
);
