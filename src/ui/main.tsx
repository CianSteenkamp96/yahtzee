import '@fontsource-variable/geist';
import '@fontsource-variable/outfit';
import { render } from 'preact';
import { gameFilesOfThisApp } from '../platform/android-game-files.ts';
import { updatesOfThisApp } from '../platform/android-updates.ts';
import { keepStorage } from '../platform/keep-storage.ts';
import { keepUpToDate } from '../platform/updates.ts';
import { gamesOnThisDevice } from '../session/index.ts';
import { App } from './app.tsx';
import './main.css';
import { settingsIn } from './settings-store.ts';
import { speakerOnThisDevice } from './sounds/index.ts';

render(
  <App
    games={gamesOnThisDevice(gameFilesOfThisApp())}
    store={settingsIn(() => localStorage)}
    speaker={speakerOnThisDevice()}
    updates={updatesOfThisApp()}
    onReady={keepUpToDate}
  />,
  document.getElementById('app') as HTMLElement,
);
keepStorage();
