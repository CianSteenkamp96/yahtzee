import { useEffect, useState } from 'preact/hooks';
import { askToShake, type CanShake, findShaking } from '../platform/shaking.ts';

export type Shaking = {
  /** `null` for a device that cannot be shaken, or that did not show it yet. */
  readonly can: CanShake | null;
  /** Shows the question of an iPhone, if it is still open. Call it straight from a tap. */
  readonly ask: () => void;
};

/**
 * What the device says about shaking. An iPhone can forget its answer when the app closes, so with the
 * switch on it gets its question again at the first tap in a game.
 */
export function useShaking({ isOn, inGame }: { isOn: boolean; inGame: boolean }): Shaking {
  const [can, setCan] = useState<CanShake | null>(null);
  useEffect(() => findShaking(setCan), []);

  const ask = () => {
    if (can !== 'yes') askToShake().then((isAllowed) => setCan(isAllowed ? 'yes' : 'no'));
  };
  useEffect(() => {
    if (!isOn || !inGame || can !== 'ask') return;
    addEventListener('click', ask, { once: true });
    return () => removeEventListener('click', ask);
  }, [isOn, inGame, can]);
  return { can, ask };
}
