import { DurableObject } from 'cloudflare:workers';
import gameModule from '../build/game.wasm';
import '../build/wasm_exec.js';
import type { Env } from './routes';

interface GameBridge {
  connect(send: (data: Uint8Array) => boolean, close: (code: number, reason: string) => boolean): number;
  frame(id: number, data: Uint8Array, binary: boolean): void;
  drop(id: number): void;
}

declare global {
  var gladius: GameBridge | undefined;
}

// Workers forbid timers and random values while the script loads, so the Go server starts on the first connection.
function startGame(): GameBridge {
  if (globalThis.gladius !== undefined) return globalThis.gladius;
  const go = new Go();
  const instance = new WebAssembly.Instance(gameModule, go.importObject);
  go.run(instance).catch((error: unknown) => console.error('the game server stopped', error));
  if (globalThis.gladius === undefined) throw new Error('the game server did not start');
  return globalThis.gladius;
}

export class GameServer extends DurableObject<Env> {
  override async fetch(_request: Request): Promise<Response> {
    const game = startGame();
    const [client, server] = Object.values(new WebSocketPair());
    const id = game.connect(
      (data) => {
        try {
          server.send(data);
          return true;
        } catch {
          return false;
        }
      },
      (code, reason) => {
        try {
          server.close(code, reason);
          return true;
        } catch {
          return false;
        }
      },
    );
    if (id === 0) return new Response('game capacity reached\n', { status: 503 });
    server.accept();
    server.binaryType = 'arraybuffer';
    server.addEventListener('message', (event) => {
      if (typeof event.data === 'string') game.frame(id, new TextEncoder().encode(event.data), false);
      else game.frame(id, new Uint8Array(event.data), true);
    });
    server.addEventListener('close', () => game.drop(id));
    server.addEventListener('error', () => game.drop(id));
    return new Response(null, { status: 101, webSocket: client });
  }
}
