import { afterEach, expect, test, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    ctx: unknown;
    constructor(ctx: unknown) {
      this.ctx = ctx;
    }
  },
}));

afterEach(() => void vi.useRealTimers());

/** Everything that a room could do to what is saved. Only what is in `allowed` works. */
const storageWith = (allowed: object) =>
  new Proxy(allowed, {
    get(target, name) {
      if (name in target) return Reflect.get(target, name);
      throw new Error(`The room used storage.${String(name)}`);
    },
  });

test('a room from a later version stays as it is, and is looked at again in an hour', async () => {
  const { Room } = await import('./index.ts');
  vi.useFakeTimers({ now: 1_000_000 });
  const setAlarm = vi.fn();
  const room = new Room({ storage: storageWith({ setAlarm }) } as never, {} as never);
  await room.alarm();
  expect(setAlarm.mock.calls).toEqual([[1_000_000 + 60 * 60_000]]);
});

test('asking for the protocol saves nothing', async () => {
  const { Room } = await import('./index.ts');
  const room = new Room({ storage: storageWith({}) } as never, {} as never);
  expect((await room.fetch()).status).toBe(200);
});
