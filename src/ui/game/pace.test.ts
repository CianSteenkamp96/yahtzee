import { expect, test } from 'vitest';
import { ann, app, setup, started } from '../../session/testing.ts';
import { ROLL_LENGTHS, ROLL_MS } from '../dice/index.ts';

test.each(ROLL_LENGTHS)(
  'the session waits for a roll exactly as long as the dice roll: %s',
  async (length) => {
    const { games, clock } = app();
    const session = await started(games, setup([ann]));
    session.act({ type: 'roll' }, { rollMs: ROLL_MS[length] });
    await clock.pass(0);
    expect(session.view.rollMs).toBe(ROLL_MS[length]);
    await clock.pass(ROLL_MS[length] - 1);
    expect(session.view.rolling).toBe(true);
    await clock.pass(1);
    expect(session.view.rolling).toBe(false);
  },
);
