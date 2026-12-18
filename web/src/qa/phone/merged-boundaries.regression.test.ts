import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { showNotice } from '../../notices';
import { installActualSessions, sessionFrame, socketForNewGame } from '../inventory/actual-integration-game';
import { PHONE, PLATE, readSaved, ride, slot } from './phone-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));

const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 3 } as const;
const HYDRATION = { phase: 'training', elapsedMs: 6000, sips: 2 } as const;
const SAVED = { slots: [PLATE, BOTTLE, PHONE, null], selected: 2 };
let network: ReturnType<typeof installActualSessions> | undefined;

beforeEach(() => { vi.spyOn(Math, 'random').mockReturnValue(0.99); vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { network?.destroy(); network = undefined; vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('merged phone inventory and membership boundaries', () => {
  it('keeps partial water and hydration progress through phone settings and a real train exit', () => {
    const game = ride({ inventory: readSaved(SAVED), hydration: HYDRATION });
    expect(game.checkpoint()).toEqual(SAVED);
    game.text('Use phone'); game.text('Next');
    slot(game, 1); game.run(9000);
    expect(showNotice).toHaveBeenCalledWith('closePhone');
    expect(game.checkpoint()).toEqual(SAVED);
    for (const route of ['settings', 'gameSettings'] as const) {
      game.button(route); game.run(3000); game.text(route === 'settings' ? 'Done' : 'Back');
      expect(game.words()).toContain('Hip escape'); expect(game.checkpoint()).toEqual(SAVED);
    }
    game.text('Close'); slot(game, 1); game.text('Drink');
    expect(game.checkpoint()).toEqual({ ...SAVED, slots: [PLATE, { ...BOTTLE, remainingSips: 2 }, PHONE, null], selected: 1 });
    slot(game, 2); game.use('trainDoor'); game.run(1000);
    expect(game.room()).toBe('samgori');
    expect(game.transitions.at(-1)?.data).toMatchObject({
      inventory: { slots: [PLATE, { ...BOTTLE, remainingSips: 2 }, PHONE, undefined], selected: 2 }, hydration: HYDRATION,
    });
  });

  it('keeps phone and water private while the settings roster uses the same live shared membership', () => {
    vi.useFakeTimers(); network = installActualSessions({ managed: true });
    const game = ride({ inventory: readSaved(SAVED), hydration: HYDRATION });
    const socket = socketForNewGame(0); sessionFrame(socket, 900_000);
    const session = network.sessions.get(game.clock()); assert(session !== undefined);
    game.run(20);
    game.key('ArrowRight'); game.run(40);
    expect(socket.ackIntent().body).toMatchObject({ case: 'move', value: { direction: 1 } });
    game.text('Use phone'); game.key('ArrowRight', 'keyup');
    expect(socket.ackIntent().body).toMatchObject({ case: 'move', value: { direction: 0 } });
    game.text('Next'); game.run(20);
    const initial = socket.frames()[0];
    assert(initial?.payload.case === 'openGame' && initial.payload.value.request.case === 'create');
    expect(initial.payload.value.request.value.inventory?.slots).toMatchObject([
      { index: 0, item: 'plate', sourceId: PLATE.sourceId },
      { index: 1, item: 'waterBottle', sourceId: BOTTLE.sourceId, details: { case: 'waterBottle', value: { remainingSips: 3 } } },
      { index: 2, item: 'phone', sourceId: PHONE.sourceId },
    ]);
    game.button('gameSettings');
    expect(socket.ackIntent({ paused: true }).body).toMatchObject({ case: 'pause' });
    game.text('Online players');
    const request = socket.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
    assert(request?.payload.case === 'rosterRequest'); expect(request.payload.value.requestId).toBeGreaterThan(0);
    socket.receive({ payload: { case: 'roster', value: { requestId: request.payload.value.requestId, players: [{ id: 7n, name: 'Mariam' }] } } });
    for (let elapsed = 0; elapsed < 1000 && !game.words().includes('Mariam'); elapsed += 20) vi.advanceTimersByTime(20);
    expect(game.words()).toContain('Mariam');
    const time = game.clock().totalMs();
    vi.advanceTimersByTime(900); sessionFrame(socket, time + 300, 2); game.run(20);
    expect(game.clock().totalMs()).toBeGreaterThan(time);
    expect(game.checkpoint()).toEqual(SAVED);
    game.text('Close'); game.text('Back');
    expect(socket.ackIntent({ paused: true }).body).toMatchObject({ case: 'editProfile' });
    expect(socket.ackIntent({ paused: false }).body).toMatchObject({ case: 'resume' });
    game.run(20);
    expect(game.words()).toContain('Hip escape');
    game.text('Close'); game.run(20);
    const frames = socket.frames();
    expect(socket.intents().map((intent) => intent.body.case)).toEqual(['move', 'move', 'pause', 'editProfile', 'resume']);
    expect(frames.some((frame) => frame.payload.case === 'here')).toBe(false);
    expect(frames.some((frame) => frame.payload.case === 'profile')).toBe(true);
    expect(frames.some((frame) => frame.payload.case === 'rosterRequest')).toBe(true);
    expect(network.sessions.size).toBe(1); expect(game.clock().shared()).toBe(true);
    for (const frame of frames) {
      if (frame.payload.case === 'profile') expect(frame.payload.value).toMatchObject({ name: 'Nika' });
    }
    for (const bytes of socket.sent.slice(1)) for (const privateValue of [PHONE.sourceId, BOTTLE.sourceId, 'remainingSips', 'Hip escape']) expect(new TextDecoder().decode(bytes)).not.toContain(privateValue);
    const secret = new TextEncoder().encode(`sourceId=${PHONE.sourceId};bottle=${BOTTLE.sourceId};remainingSips=3`);
    socket.receive({ payload: { case: 'players', value: { players: [{ id: 7n, character: { x: 0.4, pose: 1, gender: 1, age: 30, kimono: 'black', belt: 2 } }] } } }, Uint8Array.from([0xa2, 0x06, secret.length, ...secret]));
    expect(session.others()).toEqual([{ id: 7, x: 0.4, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white' }]);
    expect(game.checkpoint()).toEqual(SAVED);
  });
});
