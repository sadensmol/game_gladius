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
    vi.useFakeTimers(); network = installActualSessions({ managed: true });
    const game = startActualGame({ room: 'varketiliStreet', from: 'varketili', inventory: { slots: [TOWEL, undefined, undefined, undefined], selected: 0 } });
    const socket = socketForNewGame(0); sessionFrame(socket, 900_000);
    const session = network.sessions.get(game.clock()); assert(session !== undefined);
    game.run(20);
    game.key('ArrowRight'); game.run(40);
    expect(socket.ackIntent().body).toMatchObject({ case: 'move', value: { direction: 1 } });
    game.text('Dry'); game.key('ArrowRight', 'keyup');
    expect(socket.ackIntent().body).toMatchObject({ case: 'move', value: { direction: 0 } });
    expect(game.words()).not.toContain('Dry');
    game.run(400);
    sessionFrame(socket, 1_500_000, 2);
    expect(game.words()).not.toContain('Dry');
    game.run(1099);
    expect(game.words()).not.toContain('Dry');
    game.run(1);
    expect(game.words()).toContain('Dry');
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, null, null, null], selected: 0 });
    const frames = socket.frames();
    expect(frames[0]?.payload.case).toBe('openGame');
    assert(frames[0]?.payload.case === 'openGame' && frames[0].payload.value.request.case === 'create');
    expect(frames[0].payload.value.request.value.inventory?.slots).toMatchObject([{ index: 0, item: 'towel', sourceId: TOWEL.sourceId }]);
    expect(socket.intents().map((intent) => intent.body.case)).toEqual(['move', 'move']);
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
    vi.useFakeTimers(); network = installActualSessions({ managed: true });
    const game = startActualGame({ room: 'bedroom', inventory: { slots: [TOWEL, undefined, undefined, undefined], selected: 0 } });
    const socket = socketForNewGame(0); sessionFrame(socket, 900_000);
    game.run(20);
    game.text('Dry'); game.run(400);
    expect(game.words()).not.toContain('Dry');
    game.button('gameSettings');
    expect(socket.ackIntent({ paused: true }).body).toMatchObject({ case: 'pause' });
    vi.advanceTimersByTime(2000); sessionFrame(socket, 1_500_000, 2);
    vi.advanceTimersByTime(2000); sessionFrame(socket, 1_502_000, 3); game.run(4000);
    expect(game.clock().totalMs()).toBeGreaterThan(900_000);
    game.text('Back');
    expect(socket.ackIntent({ paused: true }).body).toMatchObject({ case: 'editProfile' });
    expect(socket.ackIntent({ paused: false }).body).toMatchObject({ case: 'resume' });
    game.run(1099);
    expect(game.words()).not.toContain('Dry');
    game.run(1);
    expect(game.words()).toContain('Dry');
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, null, null, null], selected: 0 });
    const frames = socket.frames();
    expect(frames[0]?.payload.case).toBe('openGame');
    expect(socket.intents().map((intent) => intent.body.case)).toEqual(['pause', 'editProfile', 'resume']);
    expect(frames.some((frame) => frame.payload.case === 'here')).toBe(false);
    for (const bytes of socket.sent.slice(1)) {
      const text = new TextDecoder().decode(bytes);
      expect(text).not.toContain(TOWEL.sourceId);
      expect(text).not.toContain('dry');
    }
  });
});
