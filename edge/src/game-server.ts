import { DurableObject } from 'cloudflare:workers';
import gameModule from '../build/game.wasm';
import '../build/wasm_exec.js';
import { Backlog } from './backlog';
import { type GameBridge, GameRuntime, type RunningGame } from './game-runtime';
import type { Env } from './routes';

declare global {
  var gladius: GameBridge | undefined;
}

// Workers forbid timers and random values while the script loads, so the Go server starts on the first connection.
function startGo(): RunningGame {
  globalThis.gladius = undefined;
  const go = new Go();
  const instance = new WebAssembly.Instance(gameModule, go.importObject);
  const done = go.run(instance);
  const bridge = globalThis.gladius;
  if (bridge === undefined) throw new Error('the game server did not start');
  return { bridge, done };
}

const runtime = new GameRuntime(startGo);
let backlog = new Backlog();

export class GameServer extends DurableObject<Env> {
  override async fetch(request: Request): Promise<Response> {
    const address = request.headers.get('CF-Connecting-IP') ?? '';
    if (!backlog.admits(address)) return new Response('game capacity reached\n', { status: 503 });
    const game = runtime.bridge((reason) => this.restart(reason));
    const [client, server] = Object.values(new WebSocketPair());
    backlog.track(server, address);
    const send = (data: Uint8Array): boolean => {
      try {
        server.send(data);
        if (!backlog.tooSlow(server)) return true;
        backlog.closing(server);
        server.close(1008, 'client too slow');
        return false;
      } catch {
        return false;
      }
    };
    const close = (code: number, reason: string): boolean => {
      try {
        backlog.closing(server);
        server.close(code, reason);
        return true;
      } catch {
        return false;
      }
    };
    let id: number;
    try {
      id = game.connect(send, close);
    } catch (error) {
      backlog.forget(server);
      throw error;
    }
    if (typeof id !== 'number' || id === 0) {
      backlog.forget(server);
      return new Response('game capacity reached\n', { status: 503 });
    }
    server.accept();
    server.binaryType = 'arraybuffer';
    server.addEventListener('message', (event) => {
      if (typeof event.data === 'string') game.frame(id, new TextEncoder().encode(event.data), false);
      else game.frame(id, new Uint8Array(event.data), true);
    });
    const gone = (): void => {
      backlog.forget(server);
      game.drop(id);
    };
    server.addEventListener('close', gone);
    server.addEventListener('error', gone);
    return new Response(null, { status: 101, webSocket: client });
  }

  // restart resets the object after its Go game server stopped: every socket of the old server ends, and the next
  // connection starts a fresh server, as the board's container restarts.
  private restart(reason: unknown): void {
    console.error('the game server stopped', reason);
    backlog = new Backlog();
    this.ctx.abort('the game server stopped');
  }
}
