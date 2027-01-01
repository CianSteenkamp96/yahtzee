import { useEffect, useState } from 'preact/hooks';
import { screenOnThisDevice } from '../platform/screen.ts';
import type { View } from '../session/index.ts';

/** Keeps the screen on in a game, as long as someone touches it or something happens in it. */
export function useScreen(view: View, isPlaying: boolean): void {
  const [screen] = useState(screenOnThisDevice);
  const look = () => (isPlaying && !document.hidden ? screen.stir() : screen.stop());
  useEffect(look, [view, isPlaying]);
  useEffect(() => {
    addEventListener('pointerdown', look);
    addEventListener('keydown', look);
    // A browser takes its lock back when the page is hidden.
    document.addEventListener('visibilitychange', look);
    return () => {
      removeEventListener('pointerdown', look);
      removeEventListener('keydown', look);
      document.removeEventListener('visibilitychange', look);
      screen.stop();
    };
  }, [isPlaying]);
}
