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
    vi.useFakeTimers(); network = installActualSessions();
    const game = startActualGame({ room: 'varketiliStreet', from: 'varketili', inventory: { slots: [TOWEL, undefined, undefined, undefined], selected: 0 } });
    const socket = socketForNewGame(0); sessionFrame(socket, 900_000);
    game.text('Dry'); game.run(400);
    sessionFrame(socket, 1_500_000, 2);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 0, elapsedMs: 400, kind: 'dry' } });
    game.run(1600); vi.advanceTimersByTime(100);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, null, null, null], selected: 0 });
    await vi.waitFor(() => {
      const frame = socket.frames().find((frame) => frame.payload.case === 'here');
      assert(frame?.payload.case === 'here' && frame.payload.value.character !== undefined, 'the complete public appearance arrives');
    });
    const frames = socket.frames().filter((frame) => frame.payload.case === 'here');
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) {
      assert(frame.payload.case === 'here');
      const character = frame.payload.value.character; assert(character !== undefined);
      expect(Object.keys(character).filter((key) => !['$typeName', 'x', 'pose', 'gender', 'age', 'kimono', 'pushUpMs', 'busy', 'belt'].includes(key))).toEqual([]);
    }
    for (const bytes of socket.sent) expect(new TextDecoder().decode(bytes)).not.toContain(TOWEL.sourceId);
  });

  it('does not credit shared corrections or settings time to unfinished household use', () => {
    vi.useFakeTimers(); network = installActualSessions();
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
    expect(socket.frames().some((frame) => frame.payload.case === 'here')).toBe(false);
  });
});
