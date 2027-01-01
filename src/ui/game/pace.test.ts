import { expect, test } from 'vitest';
import { ann, app, setup, started } from '../../session/testing.ts';
import { THROW_MS } from '../dice/index.ts';

test('the session waits for a roll exactly as long as the dice fly', async () => {
  const { games, clock } = app();
  const session = await started(games, setup([ann]));
  session.act({ type: 'roll' });
  await clock.pass(0);
  await clock.pass(THROW_MS - 1);
  expect(session.view.rolling).toBe(true);
  await clock.pass(1);
  expect(session.view.rolling).toBe(false);
});
