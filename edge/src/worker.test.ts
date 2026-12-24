import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unstable_startWorker } from 'wrangler';
import { Belt, Gender } from '../../web/src/meet/gen/gladius/meet/v2/common_pb';
import {
  ClientFrameSchema,
  CreateGameSchema,
  GameplayProfileSchema,
  InventorySeedSchema,
  OpenStatus,
  ServerFrameSchema,
} from '../../web/src/meet/gen/gladius/meet/v2/meet_pb';

// These tests run the built edge (make edge-build) in Cloudflare's local runtime: the Worker, the Durable Object and
// the Go game server as WebAssembly.
let worker: Awaited<ReturnType<typeof unstable_startWorker>>;
let base: URL;

beforeAll(async () => {
  worker = await unstable_startWorker({
    config: 'wrangler.jsonc',
    dev: { server: { hostname: '127.0.0.1', port: 0 }, inspector: false, watch: false, logLevel: 'none' },
  });
  base = await worker.url;
}, 120_000);

afterAll(async () => {
  await worker?.dispose();
});

function createGame(): Uint8Array {
  const value = create(CreateGameSchema, {
    soloTimeMs: 480_000,
    profile: create(GameplayProfileSchema, {
      gender: Gender.GIRL,
      age: 8,
      kimono: 'black',
      belt: Belt.WHITE,
      homeStop: 'varketili',
      floor: 1,
    }),
    inventory: create(InventorySeedSchema, {}),
    startNonce: crypto.getRandomValues(new Uint8Array(32)),
  });
  return toBinary(
    ClientFrameSchema,
    create(ClientFrameSchema, { version: 2, payload: { case: 'openGame', value: { request: { case: 'create', value } } } }),
  );
}

function connect(): Promise<WebSocket> {
  const socket = new WebSocket(new URL('/meet', base).toString().replace(/^http/, 'ws'));
  socket.binaryType = 'arraybuffer';
  return new Promise((resolve, reject) => {
    socket.addEventListener('open', () => resolve(socket));
    socket.addEventListener('error', () => reject(new Error('the game socket did not open')));
  });
}

function openStatus(socket: WebSocket): Promise<OpenStatus> {
  return new Promise((resolve) => {
    socket.addEventListener('message', (event) => {
      const frame = fromBinary(ServerFrameSchema, new Uint8Array(event.data as ArrayBuffer));
      if (frame.payload.case === 'openResult') resolve(frame.payload.value.status);
    });
    socket.send(createGame());
  });
}

function closeCode(socket: WebSocket, send: string | Uint8Array): Promise<number> {
  return new Promise((resolve) => {
    socket.addEventListener('close', (event) => resolve(event.code));
    socket.send(send);
  });
}

describe('the game on the edge', () => {
  it('opens a game for each of two players', async () => {
    const players = await Promise.all([connect(), connect()]);

    const statuses = await Promise.all(players.map(openStatus));

    expect(statuses).toEqual([OpenStatus.CREATED, OpenStatus.CREATED]);
    for (const player of players) player.close();
  }, 30_000);

  it.each([
    { name: 'a text frame', frame: 'hello' as string | Uint8Array, code: 1008 },
    { name: 'a frame over 512 bytes', frame: new Uint8Array(513), code: 1009 },
  ])('closes a connection that sends $name with $code', async ({ frame, code }) => {
    const player = await connect();

    expect(await closeCode(player, frame)).toBe(code);
  }, 30_000);

  it.each([
    { name: 'a game request from a foreign page', headers: { Upgrade: 'websocket', Origin: 'https://example.com' }, status: 403 },
    { name: 'a game request without a WebSocket upgrade', headers: {}, status: 426 },
  ])('refuses $name with $status', async ({ headers, status }) => {
    const response = await worker.fetch(new URL('/meet', base).toString(), { headers });

    expect(response.status).toBe(status);
  }, 30_000);
});
