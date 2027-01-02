import { expect, test } from 'vitest';
import { gameFilesOfThisApp } from './android-game-files.ts';

test('only the Android app has files with finished games', () => {
  expect(gameFilesOfThisApp()).toBeNull();
});
