/** A page for developers: hear every set of dice sounds, with few and many dice, and feel the throw. */
import { render } from 'preact';
import { canVibrate, vibrate } from '../src/platform/vibration.ts';
import { hitsOf, planMove } from '../src/ui/dice/index.ts';
import { SOUND_NAMES, SOUNDS, speakerOnThisDevice } from '../src/ui/sounds/index.ts';
import './sounds.css';

const speaker = speakerOnThisDevice();
const COUNTS = [1, 3, 5];

function play(sound: (typeof SOUNDS)[number], dice: number) {
  const hits = Array.from({ length: dice }, () => hitsOf(planMove(Math.random, 1))).flat();
  speaker.hear(sound, hits);
  vibrate(hits);
}

render(
  <main>
    <h1>Sounds of the dice</h1>
    <p>
      Each tap is another throw. Does a set sound like its name? Are all sets equally loud?{' '}
      {canVibrate() ? 'You also feel the throw.' : 'This device does not vibrate.'}
    </p>
    {SOUNDS.filter((sound) => sound !== 'none').map((sound) => (
      <section key={sound}>
        <h2>{SOUND_NAMES[sound]}</h2>
        {COUNTS.map((dice) => (
          <button key={dice} type="button" onClick={() => play(sound, dice)}>
            {dice} {dice === 1 ? 'die' : 'dice'}
          </button>
        ))}
      </section>
    ))}
  </main>,
  document.getElementById('app') as HTMLElement,
);
