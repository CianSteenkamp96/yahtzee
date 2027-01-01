import '@fontsource-variable/geist';
import '@fontsource-variable/outfit';
import { render } from 'preact';
import { gamesOnThisDevice } from '../session/index.ts';
import { App } from './app.tsx';
import './main.css';
import { DEFAULT_SETTINGS } from './settings.ts';

render(
  <App games={gamesOnThisDevice()} settings={DEFAULT_SETTINGS} />,
  document.getElementById('app') as HTMLElement,
);
