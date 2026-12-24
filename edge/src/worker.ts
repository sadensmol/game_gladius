import { DurableObject } from 'cloudflare:workers';

export interface Env {
  readonly ASSETS: Fetcher;
  readonly GAME: DurableObjectNamespace<GameServer>;
  readonly GLADIUS_VERSION: string;
}

export class GameServer extends DurableObject<Env> {
  override async fetch(_request: Request): Promise<Response> {
    return new Response(null, { status: 404 });
  }
}

export default {
  async fetch(_request: Request, _env: Env): Promise<Response> {
    return new Response(null, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
