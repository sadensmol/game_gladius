import { afterEach, beforeEach, describe, expect, it, vi, assert } from 'vitest';
import { type Inventory } from '../inventory';
import { showNotice } from '../notices';
import { startActualGame, installActualSessions, sessionFrame, socketForNewGame } from '../test-support/combined-game';
import { APPLE, bedsidePhone, COOKIES, PHONE, PLATE, slot, ride, readSaved } from '../test-support/scene-helpers';
import { BJJ_MOVE_PICTURES, PASSENGERS } from '../assets';
import { phoneLayout } from './phone';
import type { Box } from './room-geometry';
import { handPlace, TrainingScene } from './training';

const sceneRuntime = ({ scene: undefined as unknown, scenes: [] as object[] });
vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) { sceneRuntime.scene = this; sceneRuntime.scenes.push(this); } },
}));

vi.mock('../notices', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../notices')>();
  return { ...actual, showNotice: vi.fn((...args: Parameters<typeof actual.showNotice>) => actual.showNotice(...args)) };
});

describe('pickup', () => {
beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('bedside phone', () => {
  it('takes and returns one phone through its real hand without replacing the cookies', () => {
    const game = startActualGame({ room: 'bedroom', from: 'hall' });
    expect(game.pictures('room-phone')).toHaveLength(0);
    game.use('bedsideTable');
    const { phone, point, hand } = bedsidePhone(game);
    expect(game.pictures('room-cookies')).toHaveLength(1);
    expect(game.shown().filter((node) => node.kind === 'circle' && node.interactive && node !== hand).length).toBeGreaterThan(0);
    game.tap(point);
    expect(game.checkpoint()).toEqual({ slots: [PHONE, null, null, null], selected: 0 });
    expect(phone.visible).toBe(false);
    game.use('bedsideCookies');
    expect(game.checkpoint()).toEqual({ slots: [PHONE, COOKIES, null, null], selected: 1 });
    slot(game, 0); game.tap(point);
    expect(game.checkpoint()).toMatchObject({ slots: [null, COOKIES, null, null] });
    expect(phone.visible).toBe(true);
  });

  it('fills slot two and returns that source with another slot selected after a room visit', () => {
    const inventory: Inventory = { slots: [PLATE, APPLE, undefined, undefined], selected: 1 };
    const game = startActualGame({ room: 'bedroom', from: 'hall', inventory });
    game.use('bedsideTable');
    const { point } = bedsidePhone(game); game.tap(point);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, PHONE, null], selected: 2 });
    game.use('door'); game.run(1000);
    expect(game.room()).toBe('hall');
    expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, PHONE, null], selected: 2 });
    game.use('leftDoor'); game.run(1000); game.use('bedsideTable');
    expect(game.pictures('room-phone').filter((node) => node.depth !== game.body().depth)).toHaveLength(0);
    slot(game, 0);
    for (let step = 0; step < 300 && !game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - point.x, node.y - point.y) < 1); step += 1) {
      const body = game.body();
      game.holdKey(body.x + (0.5 - body.originX) * body.displayWidth < point.x ? 'ArrowRight' : 'ArrowLeft', 40);
    }
    expect(game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - point.x, node.y - point.y) < 1), 'the owned phone retains its separate return hand').toBe(true);
    game.tap(point);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, null, null], selected: 0 });
    expect(game.pictures('room-phone').filter((node) => node.depth !== game.body().depth)).toHaveLength(1);
    game.tap(bedsidePhone(game).point);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, APPLE, PHONE, null], selected: 2 });
  });

  it('refuses a full bag at the phone hand without losing any source or slot', () => {
    const inventory: Inventory = { slots: [PLATE, APPLE, { item: 'mug' }, { item: 'towel' }], selected: 1 };
    const game = startActualGame({ room: 'bedroom', from: 'hall', inventory });
    game.use('bedsideTable');
    const { point, phone } = bedsidePhone(game);
    const before = game.checkpoint();
    vi.mocked(showNotice).mockClear(); game.tap(point);
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.checkpoint()).toEqual(before);
    expect(phone.visible).toBe(true);
    expect(game.pictures('room-cookies')).toHaveLength(1);
  });

  it('refuses phone pickup during unfinished food use without restarting the portion', () => {
    const game = startActualGame({ room: 'bedroom', from: 'hall', inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 } });
    game.use('bedsideTable');
    const { point, phone } = bedsidePhone(game);
    game.text('Eat'); game.run(400);
    const before = game.checkpoint();
    vi.mocked(showNotice).mockClear(); game.tap(point);
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    expect(game.checkpoint()).toEqual(before);
    expect(before).toMatchObject({ using: { slot: 0, elapsedMs: 400 } });
    expect(phone.visible).toBe(true);
  });
});
});

describe('ride', () => {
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
});

describe('household-boundaries', () => {
const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;
const BRUSH = { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 3 } as const;
const SLOTS = [PHONE, TOWEL, BRUSH, BOTTLE] as const;

beforeEach(() => { vi.spyOn(Math, 'random').mockReturnValue(0.99); vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('phone and reusable household inventory boundaries', () => {
  it.each([
    { kind: 'dry', selected: 1, label: 'Dry', duration: 2000 },
    { kind: 'brush', selected: 2, label: 'Brush teeth', duration: 3000 },
  ] as const)('keeps phone and all possessions through blocked selection and paused $kind completion', ({ kind, selected, label, duration }) => {
    const game = ride({ inventory: readSaved({ slots: SLOTS, selected: 0 }) });
    game.text('Use phone'); game.text('Next'); slot(game, selected);
    expect(showNotice).toHaveBeenLastCalledWith('closePhone');
    expect(game.words()).not.toContain(label);
    expect(game.checkpoint()).toEqual({ slots: SLOTS, selected: 0 });
    game.text('Close'); slot(game, selected); game.text(label); game.run(400);
    slot(game, 0);
    expect(showNotice).toHaveBeenLastCalledWith('inventoryBusy');
    expect(game.words()).not.toContain('Use phone');
    for (const route of ['settings', 'gameSettings'] as const) {
      game.button(route); game.run(5000);
      expect(game.checkpoint()).toEqual({ slots: SLOTS, selected, using: { slot: selected, elapsedMs: 400, kind } });
      game.text(route === 'settings' ? 'Done' : 'Back');
    }
    game.run(duration - 401);
    expect(game.checkpoint()).toEqual({ slots: SLOTS, selected, using: { slot: selected, elapsedMs: duration - 1, kind } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: SLOTS, selected });
    slot(game, 0); game.text('Use phone'); expect(game.words()).toContain('Frame'); game.text('Close');
    expect(game.checkpoint()).toEqual({ slots: SLOTS, selected: 0 });
  });

  it('rejects restored household tags on the phone without discarding reusable objects or partial water', () => {
    for (const kind of ['dry', 'brush'] as const) {
      expect(readSaved({ slots: SLOTS, selected: 0, using: { slot: 0, elapsedMs: 400, kind } })).toEqual({ slots: SLOTS, selected: 0 });
    }
  });
});
});

describe('merged-boundaries', () => {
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
});

describe('review-blockers', () => {
const runtime = sceneRuntime;


const ARROW = {
  code: 'ArrowRight', key: 'ArrowRight', altKey: false, ctrlKey: false, metaKey: false,
  target: { tagName: 'BODY' }, preventDefault: () => undefined,
};
const SHORT = { width: 844, height: 280 };
const NORMAL = { width: 1180, height: 820 };

beforeEach(() => { runtime.scenes.length = 0; vi.spyOn(Math, 'random').mockReturnValue(0.99); vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); runtime.scenes.length = 0; });

describe('phone review blocker regressions', () => {
  it.each(['before opening', 'during viewing'] as const)('does not replay ArrowRight repeats held $0 after Close', (heldWhen) => {
    const game = ride();
    const training = runtime.scenes.find((scene) => scene instanceof TrainingScene);
    assert(training instanceof TrainingScene);
    const keyboard = training.input.keyboard; assert(keyboard !== null);
    const inventory = game.checkpoint();
    if (heldWhen === 'before opening') {
      const initial = game.body().x;
      keyboard.emit('keydown', { ...ARROW, type: 'keydown', repeat: false }); game.run(100);
      expect(game.body().x).toBeGreaterThan(initial);
    }
    game.text('Use phone');
    if (heldWhen === 'during viewing') keyboard.emit('keydown', { ...ARROW, type: 'keydown', repeat: false });
    const position = { x: game.body().x, y: game.body().y };
    keyboard.emit('keydown', { ...ARROW, type: 'keydown', repeat: true }); game.run(100);
    expect({ x: game.body().x, y: game.body().y }).toEqual(position);
    game.text('Close');
    for (let repeat = 0; repeat < 3; repeat += 1) {
      keyboard.emit('keydown', { ...ARROW, type: 'keydown', repeat: true }); game.run(40);
      expect({ x: game.body().x, y: game.body().y }, 'OS repeats must not restore the cleared movement before key release').toEqual(position);
    }
    keyboard.emit('keyup', { ...ARROW, type: 'keyup', repeat: false }); game.run(100);
    expect({ x: game.body().x, y: game.body().y }).toEqual(position);
    keyboard.emit('keydown', { ...ARROW, type: 'keydown', repeat: false }); game.run(100);
    expect(game.body().x, 'a release followed by a fresh press restores walking').toBeGreaterThan(position.x);
    keyboard.emit('keyup', { ...ARROW, type: 'keyup', repeat: false });
    expect(game.checkpoint()).toEqual(inventory);
  });

  it.each(['resize an open viewer', 'open in a short viewport'] as const)('does not strand world input when attempting to $0', (scenario) => {
    const game = ride(); const inventory = game.checkpoint();
    game.resize(SHORT);
    const freePosition = game.body().x;
    game.holdKey('ArrowRight', 100);
    expect(game.body().x, 'the short viewport supports ordinary movement before phone use').toBeGreaterThan(freePosition);
    if (scenario === 'resize an open viewer') {
      game.resize(NORMAL);
      game.text('Use phone'); game.text('Next');
      expect(game.words()).toContain('Hip escape');
      game.resize({ width: 0, height: 0 });
      expect(game.words()).not.toContain('Close');
      game.resize(NORMAL);
      expect(game.words(), 'zero-size suspension preserves the selected card').toContain('Hip escape');
      expect(game.checkpoint()).toEqual(inventory);
      game.resize(SHORT);
    } else {
      if (game.words().includes('Use phone')) game.text('Use phone');
    }
    const close = game.shown().find((node) => node.kind === 'text' && node.text === 'Close'
      && node.x >= 0 && node.x < SHORT.width && node.y >= 0 && node.y < SHORT.height);
    if (close !== undefined) game.tap(close);
    expect(game.current()).toBe('training');
    const before = game.body().x;
    game.holdKey('ArrowRight', 100);
    expect(game.body().x, 'a nonzero viewport must provide a working exit or leave world input free').toBeGreaterThan(before);
    expect(game.room()).toBe('firstTrain');
    expect(game.checkpoint()).toEqual(inventory);
  });
});
});

describe('phone viewer in a sideways phone window', () => {
  const right = (box: Box): number => box.x + box.width;
  const bottom = (box: Box): number => box.y + box.height;
  const overlaps = (a: Box, b: Box): boolean =>
    a.x < right(b) - 0.01 && b.x < right(a) - 0.01 && a.y < bottom(b) - 0.01 && b.y < bottom(a) - 0.01;

  function expectLargePictureBesideControls(width: number, height: number): void {
    const layout = phoneLayout(width, height);
    expect(layout.picture.width, 'picture width').toBeGreaterThanOrEqual(200);
    expect(layout.panel.x).toBeGreaterThanOrEqual(0);
    expect(right(layout.panel)).toBeLessThanOrEqual(width);
    expect(bottom(layout.panel)).toBeLessThanOrEqual(height);
    const parts = { picture: layout.picture, caption: layout.caption, next: layout.next, close: layout.close };
    for (const [name, box] of Object.entries(parts)) {
      expect(box.width > 0 && box.height > 0, `${name} has a size`).toBe(true);
      expect(box.x >= layout.panel.x && right(box) <= right(layout.panel) && box.y >= layout.panel.y && bottom(box) <= bottom(layout.panel),
        `${name} inside the panel`).toBe(true);
    }
    for (const name of ['caption', 'next', 'close'] as const) {
      expect(parts[name].x, `${name} stands beside the picture`).toBeGreaterThanOrEqual(right(layout.picture) - 0.01);
    }
    for (const name of ['next', 'close'] as const) {
      expect(parts[name].width, `${name} touch width`).toBeGreaterThanOrEqual(44);
      expect(parts[name].height, `${name} touch height`).toBeGreaterThanOrEqual(44);
    }
    const entries = Object.entries(parts);
    for (const [index, [name, box]] of entries.entries()) {
      for (const [other, otherBox] of entries.slice(index + 1)) expect(overlaps(box, otherBox), `${name} overlaps ${other}`).toBe(false);
    }
  }

  it('shows the picture at least 200 px wide with the caption, Next and Close beside it in a 750 x 331 window', () => {
    expectLargePictureBesideControls(750, 331);
  });

  it('shows the picture at least 200 px wide with the caption, Next and Close beside it in a 844 x 390 window', () => {
    expectLargePictureBesideControls(844, 390);
  });
});
