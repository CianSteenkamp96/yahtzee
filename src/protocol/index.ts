/** What the app and the server say to each other. Other folders import only this file. See decision 0018. */

/** Goes up when an older app and a newer server would no longer understand each other. */
export const PROTOCOL = 1;

/** The answer of the server at `/rooms/hello`. */
export type ServerHello = { readonly protocol: number };

/**
 * Which protocol a server speaks, or `null` if this is not the answer of our server. A newer one may say more, so
 * what is not known is skipped.
 */
export function protocolOf(answer: unknown): number | null {
  const protocol = (answer as Partial<ServerHello> | null | undefined)?.protocol;
  return Number.isInteger(protocol) && Number(protocol) > 0 ? Number(protocol) : null;
}
