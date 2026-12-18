import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { BJJ_MOVE_PICTURES, PASSENGERS } from '../../assets';
import { showNotice } from '../../notices';
import { handPlace } from '../../scenes/training';
import { installActualSessions, sessionFrame, socketForNewGame } from '../inventory/actual-integration-game';
import { PHONE, PLATE, ride, slot } from './phone-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));

let network: ReturnType<typeof installActualSessions> | undefined;
beforeEach(() => { vi.spyOn(Math, 'random').mockReturnValue(0.99); vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { network?.destroy(); network = undefined; vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('standing train phone', () => {
  it('offers a selected grounded phone on all four trains with free and full seats', () => {
    for (const [room, from] of [['firstTrain', 'varketili'], ['secondTrain', 'stationSquare2'], ['firstTrainBack', 'stationSquare'], ['secondTrainBack', 'technicalUniversity']] as const) {
      const game = ride({ room, from });
      expect(game.words()).toContain('Use phone');
      game.text('Use phone'); expect(game.words()).toContain('Frame'); game.text('Close');
      game.until(() => PASSENGERS.reduce((count, passenger) => count + game.pictures(passenger.key).length, 0) === 4);
      expect(game.words()).toContain('Use phone');
      game.text('Use phone'); expect(game.words()).toContain('Frame'); game.text('Close');
    }
  });

  it('requires selection and grounded standing rather than just being in the metro', () => {
    const game = ride();
    game.text('Use phone'); expect(game.words()).toContain('Frame'); game.text('Close');
    slot(game, 0); expect(game.words()).not.toContain('Use phone');
    slot(game, 3); expect(game.words()).not.toContain('Use phone');
    slot(game, 2); game.key('ArrowUp'); game.run(20);
    expect(game.words()).not.toContain('Use phone');
    game.key('ArrowUp', 'keyup'); game.until(() => game.words().includes('Use phone'));
    game.use('seat1'); expect(game.words()).not.toContain('Use phone');
    game.use('seat1'); expect(game.words()).toContain('Use phone');
    for (const room of ['bedroom', 'varketili', 'passage', 'clubStreet'] as const) expect(ride({ room }).words()).not.toContain('Use phone');
  });

  it('cycles the five existing BJJ pictures and wraps without consuming the selected phone', () => {
    const game = ride(); const before = game.checkpoint();
    const position = { x: game.body().x, y: game.body().y };
    game.text('Use phone');
    for (const [move, caption] of [['frame', 'Frame'], ['hip-escape', 'Hip escape'], ['technical-stand-up', 'Technical stand-up'], ['bridge', 'Bridge'], ['hip-switch', 'Hip switch'], ['frame', 'Frame']] as const) {
      expect(game.words()).toContain(caption);
      expect(game.shown().filter((node) => node.kind === 'image' && Object.values(BJJ_MOVE_PICTURES).some((picture) => picture.key === node.key)).map((node) => node.key)).toEqual([BJJ_MOVE_PICTURES[move].key]);
      game.text('Next');
    }
    game.text('Close');
    expect(game.checkpoint()).toEqual(before);
    expect({ x: game.body().x, y: game.body().y }).toEqual(position);
    game.text('Use phone'); expect(game.words()).toContain('Frame');
  });

  it('refuses world input while open and releases held input on Close without moving or changing slots', () => {
    const game = ride();
    game.key('ArrowRight'); game.button('left');
    const before = { x: game.body().x, y: game.body().y };
    const inventory = game.checkpoint();
    game.text('Use phone'); expect(game.words()).toContain('Frame');
    for (const code of ['ArrowLeft', 'ArrowUp', 'Space']) game.key(code);
    game.button('right'); game.button('up'); slot(game, 0);
    game.tap(handPlace('trainDoor', game.window.width, game.window.height));
    game.tap({ x: 8, y: game.window.height / 2 });
    game.run(400);
    expect(showNotice).toHaveBeenCalledWith('closePhone');
    expect(game.words()).toContain('Frame');
    expect({ x: game.body().x, y: game.body().y }).toEqual(before);
    expect(game.room()).toBe('firstTrain'); expect(game.transitions).toEqual([]);
    expect(game.checkpoint()).toEqual(inventory);
    game.text('Close'); game.run(400);
    expect({ x: game.body().x, y: game.body().y }).toEqual(before);
    expect(game.checkpoint()).toEqual(inventory);
    game.holdKey('ArrowRight', 100); expect(game.body().x).toBeGreaterThan(before.x);
  });

  it('retains the current picture train position and phone through both actual settings routes', () => {
    const game = ride(); game.text('Use phone'); game.text('Next');
    const before = { x: game.body().x, y: game.body().y };
    for (const route of ['settings', 'gameSettings'] as const) {
      const time = game.clock().totalMs(); game.button(route);
      expect(game.current()).toBe(route === 'settings' ? 'character-setup' : 'game-settings');
      if (route === 'settings') game.field(0, 'Edited Nika');
      game.run(9000); expect(game.clock().totalMs()).toBe(time);
      game.text(route === 'settings' ? 'Done' : 'Back');
      expect(game.room()).toBe('firstTrain'); expect(game.words()).toContain('Hip escape');
      expect({ x: game.body().x, y: game.body().y }).toEqual(before);
      expect(game.checkpoint()).toEqual({ slots: [PLATE, null, PHONE, null], selected: 2 });
    }
    expect(game.character()).toMatchObject({ name: 'Edited Nika' });
    expect(game.lifecycle).toEqual(['sleep:training', 'wake:training', 'sleep:training', 'wake:training']);
  });

  it('keeps the live picture and possession when device saves fail during settings and hidden resize', () => {
    const game = ride(); game.text('Use phone'); game.text('Next'); game.text('Next');
    const before = game.body().x;
    game.refuseSaves();
    for (const route of ['settings', 'gameSettings'] as const) {
      game.button(route); game.resize({ width: 390, height: 844 }); game.resize({ width: 1180, height: 820 });
      if (route === 'settings') game.field(0, 'Edited Nika');
      game.text(route === 'settings' ? 'Done' : 'Back');
      expect(game.words()).toContain('Technical stand-up'); expect(game.body().x).toBeCloseTo(before, 5);
    }
    expect(game.refusedWrites()).toBeGreaterThan(0);
    expect(game.character()).toMatchObject({ name: 'Edited Nika' });
    game.text('Close'); expect(game.words()).toContain('Use phone');
    game.use('trainDoor'); game.run(1000);
    expect(game.transitions.at(-1)?.data).toMatchObject({ inventory: { slots: [PLATE, undefined, PHONE, undefined], selected: 2 } });
  });

  it('keeps solo clock train stops and passenger boarding at ordinary standing pace while viewing', () => {
    const game = ride(); game.text('Use phone');
    const time = game.clock().totalMs();
    game.run(9000);
    expect(game.clock().totalMs() - time).toBeCloseTo(3000, 5);
    expect(game.words()).toContain('Samgori');
    game.until(() => PASSENGERS.reduce((count, passenger) => count + game.pictures(passenger.key).length, 0) === 4);
    expect(game.words()).toContain('Frame');
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, PHONE, null], selected: 2 });
    game.text('Close'); game.until(() => game.words().includes('Isani'));
    game.use('trainDoor'); game.run(1000); expect(game.room()).toBe('isani');
  });

  it('publishes only busy eligibility while shared settings and reconnect retain the private viewer', () => {
    vi.useFakeTimers(); network = installActualSessions({ managed: true });
    const game = ride(); const socket = socketForNewGame(0); sessionFrame(socket, 900_000);
    const session = network.sessions.get(game.clock()); assert(session !== undefined);
    game.run(20);
    game.key('ArrowRight'); game.run(40);
    expect(socket.ackIntent().body).toMatchObject({ case: 'move', value: { direction: 1 } });
    game.text('Use phone'); game.key('ArrowRight', 'keyup');
    expect(socket.ackIntent().body).toMatchObject({ case: 'move', value: { direction: 0 } });
    game.text('Next'); game.run(20);
    const initialFrames = socket.frames();
    expect(initialFrames[0]?.payload.case).toBe('openGame');
    assert(initialFrames[0]?.payload.case === 'openGame' && initialFrames[0].payload.value.request.case === 'create');
    expect(initialFrames[0].payload.value.request.value.inventory?.slots).toMatchObject([
      { index: 0, item: 'plate', sourceId: PLATE.sourceId },
      { index: 2, item: 'phone', sourceId: PHONE.sourceId },
    ]);
    expect(initialFrames.some((frame) => frame.payload.case === 'here')).toBe(false);
    for (const route of ['settings', 'gameSettings'] as const) {
      game.button(route); const time = game.clock().totalMs();
      expect(socket.ackIntent({ paused: true }).body).toMatchObject({ case: 'pause' });
      vi.advanceTimersByTime(900); sessionFrame(socket, time + 300, route === 'settings' ? 2 : 3); game.run(20);
      expect(game.clock().totalMs()).toBeGreaterThan(time);
      game.text(route === 'settings' ? 'Done' : 'Back');
      expect(socket.ackIntent({ paused: true }).body).toMatchObject({ case: 'editProfile' });
      expect(socket.ackIntent({ paused: false }).body).toMatchObject({ case: 'resume' });
      game.run(20);
      expect(game.words()).toContain('Hip escape');
    }
    socket.close(); vi.advanceTimersByTime(1000); const reconnect = socketForNewGame(1);
    sessionFrame(reconnect, 480_000, 1, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'); game.run(20);
    expect(game.clock().rebaseMs()).toBeLessThan(0); expect(game.words()).toContain('Hip escape');
    expect(game.room()).toBe('firstTrain');
    game.text('Close'); game.run(20);
    game.key('Digit3');
    expect(reconnect.ackIntent().body).toMatchObject({ case: 'selectSlot', value: { slot: 2 } });
    expect(socket.intents().map((intent) => intent.body.case)).toEqual(['move', 'move', 'pause', 'editProfile', 'resume', 'pause', 'editProfile', 'resume']);
    const reconnectFrames = reconnect.frames();
    expect(reconnectFrames[0]?.payload.case).toBe('openGame');
    assert(reconnectFrames[0]?.payload.case === 'openGame' && reconnectFrames[0].payload.value.request.case === 'resume');
    expect(reconnect.intents().map((intent) => intent.body.case)).toEqual(['selectSlot']);
    for (const bytes of socket.sent.slice(1)) for (const privateValue of [PHONE.sourceId, 'gladius.inventory', 'Hip escape']) expect(new TextDecoder().decode(bytes)).not.toContain(privateValue);
    for (const bytes of reconnect.sent) for (const privateValue of [PHONE.sourceId, 'gladius.inventory', 'Hip escape']) expect(new TextDecoder().decode(bytes)).not.toContain(privateValue);
    expect(reconnectFrames.some((frame) => frame.payload.case === 'here')).toBe(false);
    const secret = new TextEncoder().encode(`sourceId=${PHONE.sourceId};move=Hip escape`);
    reconnect.receive({ payload: { case: 'players', value: { players: [{ id: 7n, character: { x: 0.5, pose: 1, gender: 2, age: 30, kimono: 'blue', busy: true } }] } } }, Uint8Array.from([0xa2, 0x06, secret.length, ...secret]));
    expect(session.others()).toEqual([{ id: 7, x: 0.5, pose: 'stand', gender: 'boy', age: 30, kimono: 'blue', busy: true }]);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, PHONE, null], selected: 2 });
  });

  it('rejects stale high fives while viewing and restores normal eligibility after Close', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const game = ride(); const socket = socketForNewGame(0); sessionFrame(socket, 900_000);
    game.text('Use phone'); game.run(20); vi.advanceTimersByTime(100);
    const before = game.body().y;
    const peer = { id: 7n, character: { x: 0.5, pose: 1, gender: 2, age: 30, kimono: 'blue' } };
    socket.receive({ payload: { case: 'players', value: { players: [peer] } } });
    socket.receive({ payload: { case: 'five', value: { from: 7n } } });
    game.run(100); expect(game.body().y).toBe(before);
    game.text('Close'); game.run(20); vi.advanceTimersByTime(100);
    socket.receive({ payload: { case: 'five', value: { from: 7n } } });
    game.run(100); expect(game.body().y).toBeLessThan(before);
  });
});
