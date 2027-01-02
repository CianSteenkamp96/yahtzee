/** Waits until what is online is right. In a file of its own, because the release of the Android app uses it too. */

/** Cloudflare says that a new version can take some seconds to reach every place. */
const LIMIT = 2 * 60_000;
const PAUSE = 5_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Looks again until there are no differences, or the time is over. Gives those that are left then. */
export async function waitFor(
  look: () => Promise<string[]>,
  now: () => number = Date.now,
  pause: (ms: number) => Promise<void> = sleep,
): Promise<string[]> {
  const end = now() + LIMIT;
  for (;;) {
    const found = await look();
    if (found.length === 0 || now() + PAUSE > end) return found;
    await pause(PAUSE);
  }
}
