/** The Cloudflare Worker. It gets only the paths that are no file of the app. See decision 0018. */
import { DurableObject } from 'cloudflare:workers';
import type { ServerHello } from '../protocol/index.ts';
import { PROTOCOL } from '../protocol/index.ts';

const AN_HOUR = 60 * 60_000;
/** No room can have this name, because a code has only capital letters. */
const NO_ROOM = 'hello';

/**
 * One room. This version has no games yet, and it saves nothing. Cloudflare can never go back to a version
 * without this class.
 */
export class Room extends DurableObject<Env> {
  override async fetch(): Promise<Response> {
    const hello: ServerHello = { protocol: PROTOCOL };
    return Response.json(hello, {
      headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  }

  /**
   * Only a room of a later version can have set an alarm, and then we went back to this one. It stays as it is. But
   * without another alarm nobody would ever forget it, with the names in it.
   */
  override async alarm(): Promise<void> {
    await this.ctx.storage.setAlarm(Date.now() + AN_HOUR);
  }
}

export default {
  async fetch(request, env) {
    const isHello = request.method === 'GET' && new URL(request.url).pathname === '/rooms/hello';
    // `ROOMS` off is the way forward when a version with rooms is wrong: then there are only files.
    if (env.ROOMS === 'on' && isHello) return env.ROOM.getByName(NO_ROOM).fetch(request);
    // There is no such file, and this says so with the headers of every file.
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
