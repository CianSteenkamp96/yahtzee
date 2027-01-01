/** The sound of the dice. See decision 0011. */
import { arcade } from './arcade.ts';
import felt from './felt.wav';
import glass from './glass.wav';
import leather from './leather.wav';
import { samplesOf } from './plan.ts';
import { type Speaker, speakerOn } from './speaker.ts';
import wood from './wood.wav';

export { SOUND_NAMES, SOUNDS, type Sound } from './sets.ts';
export type { Speaker } from './speaker.ts';

const FILES = { wood, felt, leather, glass };

/** Once for the whole app: a browser allows only a few. */
export function speakerOnThisDevice(): Speaker {
  const speaker = speakerOn({
    makeContext() {
      // So an iPhone follows its silent switch, and other people's music plays on.
      const { audioSession } = navigator as { audioSession?: { type: string } };
      if (audioSession) audioSession.type = 'ambient';
      return new AudioContext({ latencyHint: 'interactive' });
    },
    async load(set) {
      if (set === 'arcade') return arcade();
      const answer = await fetch(FILES[set]);
      if (!answer.ok) throw new Error(`No sound: ${answer.status}`);
      return samplesOf(await answer.arrayBuffer());
    },
    isHidden: () => document.hidden,
    now: () => performance.now(),
    random: Math.random,
  });
  // These count as a tap in every browser. The start of a touch does not.
  for (const tap of ['pointerup', 'click', 'keydown']) {
    addEventListener(tap, speaker.tap, { capture: true });
  }
  document.addEventListener('visibilitychange', speaker.visible);
  return speaker;
}
