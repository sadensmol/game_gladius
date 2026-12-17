import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { installActualSessions, sessionFrame, socketForNewGame, startActualGame } from '../inventory/actual-integration-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;
let network: ReturnType<typeof installActualSessions> | undefined;

afterEach(() => { network?.destroy(); network = undefined; vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('private household active time', () => {
  it('advances drying only on local active frames and publishes no household state', async () => {
    vi.useFakeTimers(); network = installActualSessions({ seedFromScene: true });
    const game = startActualGame({ room: 'varketiliStreet', from: 'varketili', inventory: { slots: [TOWEL, undefined, undefined, undefined], selected: 0 } });
    const socket = socketForNewGame(0); sessionFrame(socket, 900_000);
    const session = network.sessions.get(game.clock()); assert(session !== undefined);
    game.text('Dry'); game.run(400);
    sessionFrame(socket, 1_500_000, 2);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 0, elapsedMs: 400, kind: 'dry' } });
    game.run(1600); vi.advanceTimersByTime(1000);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, null, null, null], selected: 0 });
    const frames = socket.frames();
    expect(frames[0]?.payload.case).toBe('openGame');
    assert(frames[0]?.payload.case === 'openGame' && frames[0].payload.value.request.case === 'create');
    expect(frames[0].payload.value.request.value.inventory?.slots).toMatchObject([{ index: 0, item: 'towel', sourceId: TOWEL.sourceId }]);
    expect(frames.slice(1).length).toBeGreaterThan(0);
    expect(frames.some((frame) => frame.payload.case === 'here')).toBe(false);
    for (const bytes of socket.sent.slice(1)) {
      const text = new TextDecoder().decode(bytes);
      expect(text).not.toContain(TOWEL.sourceId);
      expect(text).not.toContain('dry');
    }
    const secret = new TextEncoder().encode(`sourceId=${TOWEL.sourceId};kind=dry`);
    socket.receive({ payload: { case: 'players', value: { players: [{ id: 7n, character: { x: 0.4, pose: 1, gender: 1, age: 8, kimono: 'black', busy: true } }] } } }, Uint8Array.from([0xa2, 0x06, secret.length, ...secret]));
    expect(session.others()).toEqual([{ id: 7, x: 0.4, pose: 'stand', gender: 'girl', age: 8, kimono: 'black', busy: true }]);
  });

  it('does not credit shared corrections or settings time to unfinished household use', () => {
    vi.useFakeTimers(); network = installActualSessions({ seedFromScene: true });
    const game = startActualGame({ room: 'bedroom', inventory: { slots: [TOWEL, undefined, undefined, undefined], selected: 0 } });
    const socket = socketForNewGame(0); sessionFrame(socket, 900_000);
    game.text('Dry'); game.run(400); game.button('gameSettings');
    vi.advanceTimersByTime(4000); sessionFrame(socket, 1_500_000, 2); game.run(4000);
    expect(game.clock().totalMs()).toBeGreaterThan(900_000);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, null, null, null], selected: 0, using: { slot: 0, elapsedMs: 400, kind: 'dry' } });
    game.text('Back'); game.run(1599);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 0, elapsedMs: 1999, kind: 'dry' } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, null, null, null], selected: 0 });
    const frames = socket.frames();
    expect(frames[0]?.payload.case).toBe('openGame');
    expect(frames.slice(1).length).toBeGreaterThan(0);
    expect(frames.some((frame) => frame.payload.case === 'here')).toBe(false);
    for (const bytes of socket.sent.slice(1)) {
      const text = new TextDecoder().decode(bytes);
      expect(text).not.toContain(TOWEL.sourceId);
      expect(text).not.toContain('dry');
    }
  });
});
