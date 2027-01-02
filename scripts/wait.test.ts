import { expect, test } from 'vitest';
import { waitFor } from './wait.ts';

test('a new version may take a while to come online, but not for ever', async () => {
  let time = 1000;
  const now = () => time;
  const pause = async (ms: number) => {
    time += ms;
  };
  const answers = [['a'], ['b'], []];
  expect(await waitFor(async () => answers.shift() ?? ['gone'], now, pause)).toEqual([]);
  expect(answers).toEqual([]);
  time = 1000;
  let asked = 0;
  // Each look takes ten seconds, because something does not answer.
  const never = async () => {
    time += 10_000;
    return [`wrong ${++asked}`];
  };
  expect(await waitFor(never, now, pause)).toEqual(['wrong 9']);
  // Two minutes, and the look that was going on.
  expect(time).toBeLessThanOrEqual(1000 + 130_000);
});
