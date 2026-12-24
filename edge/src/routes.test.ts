import { describe, expect, it } from 'vitest';
import { route, type Env } from './routes';

const HOST = 'gladius.example.test';

function edge(): { env: Env; forwarded: Request[] } {
  const forwarded: Request[] = [];
  const env = {
    ASSETS: { fetch: async () => new Response('page') },
    GAME: { getByName: () => ({ fetch: async (request: Request) => { forwarded.push(request); return new Response('game'); } }) },
    GLADIUS_VERSION: 'sha-test',
  } as unknown as Env;
  return { env, forwarded };
}

function meet(method: string, headers: Record<string, string>): Request {
  return new Request(`https://${HOST}/meet`, { method, headers });
}

const UPGRADE = { Upgrade: 'websocket', Connection: 'Upgrade' };

describe('the edge game connection', () => {
  it.each([
    { name: 'a page of another site is refused', request: meet('GET', { ...UPGRADE, Origin: 'https://example.com' }), status: 403 },
    { name: 'an origin that is no address is refused', request: meet('GET', { ...UPGRADE, Origin: 'null' }), status: 403 },
    { name: 'a plain request must upgrade', request: meet('GET', {}), status: 426 },
    { name: 'only GET opens a connection', request: meet('POST', UPGRADE), status: 405 },
    { name: 'the own page reaches the game', request: meet('GET', { ...UPGRADE, Origin: `https://${HOST.toUpperCase()}` }), status: 200 },
    { name: 'a client without an origin reaches the game', request: meet('GET', UPGRADE), status: 200 },
  ])('$name', async ({ request, status }) => {
    const { env, forwarded } = edge();

    const response = await route(request, env);

    expect(response.status).toBe(status);
    expect(forwarded.length).toBe(status === 200 ? 1 : 0);
  });
});
