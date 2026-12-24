export interface Env {
  readonly ASSETS: Fetcher;
  readonly GAME: DurableObjectNamespace;
  readonly GLADIUS_VERSION: string;
}

const text = (body: string, status = 200): Response =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

// The board's web socket library refuses a page of another host; the edge keeps that rule before the game sees the connection.
function sameOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get('Origin');
  if (origin === null || origin === '') return true;
  try {
    return new URL(origin).host.toLowerCase() === url.host.toLowerCase();
  } catch {
    return false;
  }
}

export async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const read = request.method === 'GET' || request.method === 'HEAD';
  switch (url.pathname) {
    case '/version':
      return read ? text(`game_gladius ${env.GLADIUS_VERSION}\n`) : text('method not allowed\n', 405);
    case '/healthz':
      return read ? text('ok\n') : text('method not allowed\n', 405);
    case '/meet':
      if (request.method !== 'GET') return text('method not allowed\n', 405);
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return text('upgrade required\n', 426);
      if (!sameOrigin(request, url)) return text('origin not allowed\n', 403);
      return env.GAME.getByName('gladius').fetch(request);
    default:
      return env.ASSETS.fetch(request);
  }
}
