import { describe, expect, it, vi, afterEach, assert, beforeEach } from 'vitest';
import { BATH, BATH_FRONT, GIRL, GIRL_GI_SITTING, GIRL_HOME_CLOTHES_SITTING, GIRL_SITTING, KIMONO, SHAMPOO, SOAP, TOILET_OPEN, TOWEL, WASH_CABINET_OPEN } from '../assets';
import { FakeGame, expectHand, expectPicture, type HandName, tapHand, use, walkTo } from '../test-support/fake-game';
import { expectSits, expectStands, expectTakes, expectWashes, comeInWithSettings } from '../test-support/scene-helpers';
import { type Inventory, advanceItemUse, drinkWater, refillWaterBottle, startHouseholdUse, takeItem } from '../inventory';
import { showNotice, onNotice } from '../notices';
import { inventoryLayout } from './inventory-bar';
import { STORED_PARTS } from './storage';
import { handPlace, TrainingScene } from './training';
import { TEXTS } from '../texts';
import { openCombinedGame, installActualSessions, sessionFrame, socketForNewGame, startActualGame } from '../test-support/combined-game';
import { loadInventory, saveInventory } from '../inventory-memory';
import { DISH_PICTURES } from './mcdonalds-dishes';
import { HAND_REACH } from './person-place';
import { approachSchool } from '../test-support/school-harness';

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

describe('toilet-things', () => {
function atThing(part: HandName, kimonoOn = false): FakeGame {
  const game = new FakeGame({ room: 'toilet', from: 'bedroom', kimonoOn });
  walkTo(game, part);
  expectHand(game, part);
  return game;
}

describe('the toilet', () => {
  it('opens, seats the character and closes when it stands up (TECH-129 flat AC16)', () => {
    const game = atThing('toilet');
    expectPicture(game, TOILET_OPEN, 0);
    tapHand(game, 'toilet');
    expectPicture(game, TOILET_OPEN);
    expectPicture(game, GIRL);
    expectSits(game, 'toilet');
    expectPicture(game, TOILET_OPEN, 0);
  });

  it('seats the character in the clothes that it wears (TECH-129 flat AC16)', () => {
    for (const { kimonoOn, clothes } of [
      { kimonoOn: false, clothes: GIRL_HOME_CLOTHES_SITTING },
      { kimonoOn: true, clothes: GIRL_GI_SITTING },
    ]) {
      const game = atThing('toilet', kimonoOn);
      tapHand(game, 'toilet');
      tapHand(game, 'toilet');
      expectPicture(game, clothes);
    }
  });
});

describe('the washbasin', () => {
  it('has water and foam for a moment (TECH-129 flat AC17)', () => {
    expectWashes(atThing('washbasin'), 'washbasin');
  });
});

describe('the bath', () => {
  it('lies over the character in it, and the next tap makes it stand where it stood (TECH-129 flat AC17)', () => {
    const game = atThing('bath');
    expectPicture(game, BATH);
    const stood = game.bodyMiddle();
    tapHand(game, 'bath');
    const order = game.shown();
    const [front] = expectPicture(game, BATH_FRONT);
    const bodies = [GIRL, GIRL_SITTING].flatMap((picture) => game.pictures(picture));
    expect(bodies, 'the character in the bath').toHaveLength(1);
    for (const body of bodies) {
      expect(front && order.indexOf(front), 'the front of the bath over the character').toBeGreaterThan(order.indexOf(body));
    }

    tapHand(game, 'bath');
    expectStands(game, stood, 'after the bath');
  });

  it('keeps the character in it while the arrows are held (TECH-129 flat AC17)', () => {
    const game = atThing('bath');
    const stood = game.bodyMiddle();
    tapHand(game, 'bath');
    game.holdButton('left', 500);
    game.holdButton('up', 100);
    expectHand(game, 'bath');
    tapHand(game, 'bath');
    expectStands(game, stood, 'after the bath');
  });
});

describe('the things of the toilet room', () => {
  it('are soap and shampoo in the cabinet, which opens and closes (TECH-129 flat AC18)', () => {
    const game = atThing('washCabinet');
    for (const count of [1, 0]) {
      use(game, 'washCabinet');
      for (const picture of [WASH_CABINET_OPEN, SOAP, SHAMPOO]) {
        expectPicture(game, picture, count);
      }
    }
  });

  it('are each for the character to take and put back (TECH-129 flat AC18)', () => {
    const cabinet = atThing('washCabinet');
    use(cabinet, 'washCabinet');
    expectTakes(cabinet, 'soap', SOAP);
    expectTakes(cabinet, 'shampoo', SHAMPOO);

    const wardrobe = atThing('wardrobe');
    use(wardrobe, 'wardrobe');
    expectPicture(wardrobe, KIMONO);
    expectTakes(wardrobe, 'towel', TOWEL);
    expect(wardrobe.opened, 'rooms opened').toEqual([]);
  });
});
});

describe('launch', () => {
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('household saved launch', () => {
  it('restores both possessions selection and unfinished brushing through the actual initial Done', () => {
    const page = new EventTarget();
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
    vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
    const plate = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' };
    const brush = { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' };
    const towel = { item: 'towel', sourceId: 'toilet.wardrobe.towel' };
    const saved = { slots: [plate, null, brush, towel], selected: 2, using: { slot: 2, elapsedMs: 400, kind: 'brush' } };
    const game = comeInWithSettings('en', { initialSetup: true, savedRecords: {
      'gladius.inventory': JSON.stringify(saved),
      'gladius.character': JSON.stringify({ gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, pet: 'none', kimono: 'white', homeStop: 'varketili' }),
      'gladius.language': 'en',
    } });
    expect(game.current()).toBe('character-setup');
    game.words('Done');
    expect(game.starts[0]).toEqual({ key: 'training', data: { room: 'bedroom', inventory: {
      slots: [plate, undefined, brush, towel], selected: 2, using: { slot: 2, elapsedMs: 400, kind: 'brush' },
    } } });
    game.run(2599);
    page.dispatchEvent(new Event('pagehide'));
    expect(JSON.parse(game.storage.get('gladius.inventory') ?? 'null')).toMatchObject({ slots: saved.slots });
    expect(JSON.parse(game.storage.get('gladius.inventory') ?? 'null')).toEqual({
      slots: saved.slots, selected: 2, using: { slot: 2, elapsedMs: 2999, kind: 'brush' },
    });
    game.run(1);
    expect(JSON.parse(game.storage.get('gladius.inventory') ?? 'null')).toEqual({ slots: saved.slots, selected: 2 });
  });
});
});

describe('scene', () => {
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;
const BRUSH = { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' } as const;
const FULL: Inventory = { slots: [PLATE, { item: 'apple' }, { item: 'mug' }, TOWEL], selected: 1 };

function start(data: Parameters<typeof openCombinedGame>[0]) {
  const game = openCombinedGame(data);
  if (data.language !== undefined) {
    const getItem = game.device.localStorage.getItem;
    vi.spyOn(game.device.localStorage, 'getItem').mockImplementation((key) => key === 'gladius.language' ? data.language ?? 'en' : getItem(key));
  }
  for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
  game.start();
  return game;
}

function brushHand(game: ReturnType<typeof start>) {
  const part = STORED_PARTS.find((part) => String(part) === 'toothbrush');
  assert(part !== undefined, 'the storage catalogue supplies the toothbrush source');
  const source = handPlace(part, game.window.width, game.window.height);
  for (let step = 0; step < 300; step += 1) {
    const hand = game.shown().find((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - source.x, node.y - source.y) < 1);
    if (hand !== undefined) return hand;
    const middle = game.body().x + (0.5 - game.body().originX) * game.body().displayWidth;
    game.holdKey(middle < source.x ? 'ArrowRight' : 'ArrowLeft', 40);
  }
  assert.fail('the nearby toothbrush pickup and explicit return hand must be reachable');
}

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('household scene interactions', () => {
  it('takes and explicitly returns the cabinet toothbrush while another slot stays selected', () => {
    const game = start({ room: 'toilet', from: 'bedroom', inventory: { slots: [PLATE, undefined, undefined, undefined], selected: 0 } });
    game.use('washCabinet');
    game.tap(brushHand(game));
    expect(game.checkpoint()).toEqual({ slots: [PLATE, BRUSH, null, null], selected: 1 });
    const slot = inventoryLayout(game.window.width, game.window.height)[0]; assert(slot !== undefined);
    game.tap({ x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 });
    game.tap(brushHand(game));
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, null, null, null], selected: 0 });
    game.key('Space'); game.key('Space', 'keyup');
    expect(game.checkpoint()).toEqual({ slots: [PLATE, BRUSH, null, null], selected: 1 });
    game.text('Brush teeth'); game.run(2999);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, BRUSH, null, null], selected: 1, using: { slot: 1, elapsedMs: 2999, kind: 'brush' } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, BRUSH, null, null], selected: 1 });
  });

  it('refuses a full toothbrush pickup with the chosen-language notice and preserves the source', () => {
    const game = start({ room: 'toilet', from: 'bedroom', inventory: FULL, language: 'uk' });
    game.use('washCabinet');
    const source = brushHand(game);
    game.tap(source);
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.words().some((text) => text.includes(TEXTS.uk.inventory.title))).toBe(true);
    expect(TEXTS.uk.notices.inventoryFull).toMatch(/\S/);
    expect(game.checkpoint()).toEqual({ slots: FULL.slots, selected: 1 });
    expect(brushHand(game)).toBe(source);
  });

  it('retries a refused full pickup without duplication and takes the source only after an explicit return', () => {
    const game = start({ room: 'toilet', from: 'bedroom', inventory: FULL });
    game.use('washCabinet');
    for (let attempt = 0; attempt < 2; attempt += 1) game.tap(brushHand(game));
    expect(showNotice).toHaveBeenCalledTimes(2);
    expect(showNotice).toHaveBeenLastCalledWith('inventoryFull');
    expect(game.checkpoint()).toEqual({ slots: FULL.slots, selected: 1 });
    game.use('wardrobe'); game.use('towel');
    game.tap(brushHand(game));
    expect(game.checkpoint()).toEqual({ slots: [PLATE, { item: 'apple' }, { item: 'mug' }, BRUSH], selected: 3 });
  });

  it('resumes the same dry activity through both actual settings and a paused door transition', () => {
    const inventory: Inventory = { slots: [PLATE, undefined, TOWEL, undefined], selected: 2 };
    const game = start({ room: 'toilet', from: 'bedroom', inventory });
    const door = handPlace('leftDoor', game.window.width, game.window.height);
    for (let step = 0; step < 300; step += 1) {
      if (game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - door.x, node.y - door.y) < 1)) break;
      const body = game.body();
      game.holdKey(body.x + (0.5 - body.originX) * body.displayWidth < door.x ? 'ArrowRight' : 'ArrowLeft', 40);
    }
    const approached = game.body();
    expect(game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - door.x, node.y - door.y) < 1),
      `door reach: door=${door.x}, body=${approached.x}, center=${approached.x + (0.5 - approached.originX) * approached.displayWidth}`)
      .toBe(true);
    game.text('Dry'); game.run(400);
    for (const route of ['settings', 'gameSettings'] as const) {
      game.button(route);
      if (route === 'settings') game.field(0, 'Edited Nika');
      game.run(4000);
      expect(game.checkpoint()).toEqual({ slots: [PLATE, null, TOWEL, null], selected: 2, using: { slot: 2, elapsedMs: 400, kind: 'dry' } });
      game.text(route === 'settings' ? 'Done' : 'Back');
    }
    game.tap(door); game.until(() => game.room() === 'bedroom');
    expect(game.transitions.at(-1)?.data?.inventory).toEqual({ ...inventory, using: { slot: 2, elapsedMs: 400, kind: 'dry' } });
    game.run(1599);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 2, elapsedMs: 1999, kind: 'dry' } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, TOWEL, null], selected: 2 });
  });

  it('pauses an unfinished dry activity in the bath and resumes only its remaining active time', () => {
    const game = start({ room: 'toilet', from: 'bedroom', inventory: { slots: [TOWEL, PLATE, undefined, undefined], selected: 0 } });
    game.use('bath'); game.use('bath');
    game.text('Dry'); game.run(400); game.use('bath'); game.run(4000);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, PLATE, null, null], selected: 0, using: { slot: 0, elapsedMs: 400, kind: 'dry' } });
    game.use('bath'); game.run(1600);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, PLATE, null, null], selected: 0 });
  });

  it('keeps live household use and source ownership when every device save refuses', () => {
    const game = start({ room: 'toilet', from: 'bedroom', inventory: { slots: [TOWEL, PLATE, undefined, undefined], selected: 0 } });
    game.refuseSaves();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    game.text('Dry'); game.run(400);
    game.button('gameSettings'); game.run(4000); game.text('Back'); game.run(1600);
    expect(game.refusedWrites()).toBeGreaterThan(0);
    game.use('leftDoor'); game.run(1000);
    expect(game.transitions.at(-1)?.data?.inventory).toEqual({ slots: [TOWEL, PLATE, undefined, undefined], selected: 0 });
  });
});
});

describe('shared-time', () => {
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
});

describe('hydration-household', () => {
const KEY = 'gladius.inventory';
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 7 } as const;
const ITEMS = [
  { entry: { item: 'towel', sourceId: 'toilet.wardrobe.towel' }, kind: 'dry', action: 'Dry', duration: 2000 },
  { entry: { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' }, kind: 'brush', action: 'Brush teeth', duration: 3000 },
] as const;
const notices: string[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });
let network: ReturnType<typeof installActualSessions> | undefined;

beforeEach(() => { notices.length = 0; });
afterEach(() => { network?.destroy(); network = undefined; vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('household continuity with finite hydration', () => {
  it.each(ITEMS)('keeps returned and held water through $kind saving completion and later drinking', ({ entry, kind, duration }) => {
    let raw: string | null = null;
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === KEY ? raw : null, setItem: (_key: string, value: string) => { raw = value; } });
    for (const amount of [0, 5]) {
      const inventory: Inventory = { slots: [PLATE, undefined, entry, undefined], selected: 2, storedWaterSips: amount };
      const partial = advanceItemUse(startHouseholdUse(inventory, kind), 400);
      saveInventory(partial);
      const restored = loadInventory();
      expect(restored).toEqual({ ...inventory, using: { slot: 2, elapsedMs: 400, kind } });
      const almost = advanceItemUse(restored, duration - 401);
      expect(almost).toEqual({ ...inventory, using: { slot: 2, elapsedMs: duration - 1, kind } });
      const completed = advanceItemUse(almost, 1);
      expect(completed).toEqual(inventory);
      saveInventory(completed);
      const pickup = takeItem(loadInventory(), { ...BOTTLE, remainingSips: 12 });
      expect(pickup).toEqual({ outcome: 'taken', inventory: { slots: [PLATE, { ...BOTTLE, remainingSips: amount }, entry, undefined], selected: 1 } });
      expect(drinkWater(pickup.inventory, 1).outcome).toBe(amount === 0 ? 'empty' : 'drank');
    }
    const held: Inventory = { slots: [BOTTLE, PLATE, entry, undefined], selected: 2 };
    const partial = advanceItemUse(startHouseholdUse(held, kind), 400);
    expect(drinkWater(partial, 0)).toEqual({ outcome: 'busy', inventory: partial });
    expect(refillWaterBottle(partial, 0)).toBe(partial);
    const completed = advanceItemUse(partial, duration - 400);
    expect(completed).toEqual(held);
    expect(completed.slots[0]).toBe(BOTTLE);
    saveInventory(completed);
    expect(drinkWater(loadInventory(), 0)).toEqual({ outcome: 'drank', inventory: { ...held, slots: [{ ...BOTTLE, remainingSips: 6 }, PLATE, entry, undefined] } });
  });

  it('rejects household and unknown use tags on a saved bottle without losing its finite contents', () => {
    for (const kind of ['dry', 'brush', 'unknown']) {
      vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ slots: [BOTTLE, PLATE, null, null], selected: 0, using: { slot: 0, elapsedMs: 400, kind } }) });
      const loaded = loadInventory();
      expect(loaded).toEqual({ slots: [BOTTLE, PLATE, undefined, undefined], selected: 0 });
      expect(drinkWater(loaded, 0)).toEqual({ outcome: 'drank', inventory: { slots: [{ ...BOTTLE, remainingSips: 6 }, PLATE, undefined, undefined], selected: 0 } });
    }
  });

  it.each(ITEMS)('resumes pending $kind only after closed-lesson recovery and reconnect without spending bottle water', ({ entry, kind, action, duration }) => {
    vi.useFakeTimers(); network = installActualSessions();
    const game = startActualGame({ room: 'club', from: 'clubStreet', kimonoOn: true,
      inventory: { slots: [BOTTLE, PLATE, entry, undefined], selected: 2 } });
    game.until(() => game.words().includes('Practice'));
    const socket = socketForNewGame(0);
    sessionFrame(socket, 2100000);
    game.text(action); game.run(400);
    const pending = { slots: [BOTTLE, PLATE, entry, null], selected: 2, using: { slot: 2, elapsedMs: 400, kind } };
    expect(game.checkpoint()).toEqual(pending);
    game.text('Practice');
    game.until(() => game.words().includes('Frame') && game.words().includes('Hip escape'));
    game.text('Drink');
    expect(notices).toContain('inventoryBusy');
    expect(game.checkpoint()).toEqual(pending);
    sessionFrame(socket, 2112000, 2); game.run(20);
    expect(notices).toContain('dehydrated');
    game.text('Close');
    game.button('gameSettings');
    socket.close(); vi.advanceTimersByTime(1000);
    const reconnect = socketForNewGame(1);
    const epoch = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    sessionFrame(reconnect, 9000000, 1, epoch); game.run(500);
    expect(game.checkpoint()).toEqual(pending);
    game.text('Back');
    sessionFrame(reconnect, 9013000, 2, epoch); game.run(20);
    expect(game.words()).toContain('Practice');
    expect(game.checkpoint()).toEqual(pending);
    game.run(duration - 401);
    expect(game.checkpoint()).toEqual({ ...pending, using: { slot: 2, elapsedMs: duration - 1, kind } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [BOTTLE, PLATE, entry, null], selected: 2 });
    game.text('Practice');
    game.until(() => game.words().includes('Frame') && game.words().includes('Hip escape'));
    game.text('Drink');
    expect(game.checkpoint()).toEqual({ slots: [{ ...BOTTLE, remainingSips: 6 }, PLATE, entry, null], selected: 2 });
  });
});
});

describe('restaurant-household', () => {
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const ITEMS = [
  { entry: { item: 'towel', sourceId: 'toilet.wardrobe.towel' }, kind: 'dry', action: 'Dry', remaining: 1000 },
  { entry: { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' }, kind: 'brush', action: 'Brush teeth', remaining: 2000 },
] as const;

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('restaurant meal during household use', () => {
  it.each(ITEMS)('serves both dishes during $kind and resumes only the original remaining household time', ({ entry, kind, action, remaining }) => {
    const frames = vi.spyOn(TrainingScene.prototype, 'update');
    const game = openCombinedGame({ room: 'mcdonalds', from: 'clubStreet',
      inventory: { slots: [PLATE, undefined, entry, undefined], selected: 2 } });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    game.use('counter');
    game.text(TEXTS.en.mcdonalds.dishes.burger);
    game.text(TEXTS.en.mcdonalds.dishes.cola);
    game.text(TEXTS.en.mcdonalds.order);
    const orderedAfterFrame = frames.mock.calls.length;
    const table = handPlace('table', game.window.width, game.window.height);
    const reach = Math.min(game.window.width / 800, game.window.height / 600) * HAND_REACH;
    for (let step = 0; step < 300; step += 1) {
      const actor = game.body();
      const middle = actor.x + (0.5 - actor.originX) * actor.displayWidth;
      if (Math.abs(middle - table.x) < reach) break;
      game.holdKey(middle < table.x ? 'ArrowRight' : 'ArrowLeft', 40);
    }
    const actor = game.body();
    expect(Math.abs(actor.x + (0.5 - actor.originX) * actor.displayWidth - table.x)).toBeLessThan(reach);
    const elapsed = frames.mock.calls.slice(orderedAfterFrame).reduce((total, [, delta]) => total + delta, 0);
    expect(elapsed).toBeLessThan(9000);
    game.run(9000 - elapsed);
    game.text(action); game.run(1000);
    const pending = { slots: [PLATE, null, entry, null], selected: 2, using: { slot: 2, elapsedMs: 1000, kind } };
    expect(game.checkpoint()).toEqual(pending);
    expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(1);
    game.run(500);
    expect(game.checkpoint()).toEqual(pending);
    game.use('table'); game.run(1499);
    expect(game.checkpoint()).toEqual(pending);
    expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    game.run(1);
    expect(game.pictures(DISH_PICTURES.burger.key), 'the first served dish must finish through its normal table hand during household use').toHaveLength(0);
    expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(1);
    expect(game.checkpoint()).toEqual(pending);
    game.run(500);
    expect(game.checkpoint()).toEqual(pending);
    game.use('table'); game.run(1499);
    expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(1);
    expect(game.checkpoint()).toEqual(pending);
    game.run(1);
    expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(0);
    expect(game.checkpoint()).toEqual(pending);
    game.run(remaining - 1);
    expect(game.checkpoint()).toEqual({ ...pending, using: { slot: 2, elapsedMs: remaining + 999, kind } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, entry, null], selected: 2 });
  });
});
});

describe('school-household', () => {
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;
const BRUSH = { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' } as const;
const ITEMS = [
  { entry: TOWEL, kind: 'dry', action: 'Dry', remaining: 1600 },
  { entry: BRUSH, kind: 'brush', action: 'Brush teeth', remaining: 2600 },
] as const;

function start(data: Parameters<typeof openCombinedGame>[0]) {
  const game = openCombinedGame(data);
  for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
  game.start();
  return game;
}

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('household use with the merged school visit', () => {
  it.each(ITEMS)('pauses $kind while seated through both settings and resumes the same remaining use', ({ entry, kind, action, remaining }) => {
    const game = start({ room: 'school98', schoolArea: 'cafe', from: 'avlabariStreet',
      inventory: { slots: [PLATE, undefined, entry, undefined], selected: 2 } });
    approachSchool(game, 'seat');
    game.text(action); game.run(400); game.text(TEXTS.en.school.sit); game.run(4000);
    expect(game.words()).toContain(TEXTS.en.school.getUp);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, entry, null], selected: 2, using: { slot: 2, elapsedMs: 400, kind } });
    for (const route of ['settings', 'gameSettings'] as const) {
      game.button(route); game.run(4000); game.text(route === 'settings' ? 'Done' : 'Back');
      expect(game.words()).toContain(TEXTS.en.school.getUp);
      expect(game.checkpoint()).toEqual({ slots: [PLATE, null, entry, null], selected: 2, using: { slot: 2, elapsedMs: 400, kind } });
    }
    game.text(TEXTS.en.school.getUp); game.run(remaining - 1);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 2, elapsedMs: remaining + 399, kind } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, entry, null], selected: 2 });
  });

  it('pauses brushing during school washing and settings without losing either possession', () => {
    const game = start({ room: 'school98', schoolArea: 'cafe', from: 'avlabariStreet',
      inventory: { slots: [TOWEL, BRUSH, PLATE, undefined], selected: 1 } });
    approachSchool(game, 'sink');
    game.text('Brush teeth'); game.run(400); game.text(TEXTS.en.school.washHands); game.run(1000);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, BRUSH, PLATE, null], selected: 1, using: { slot: 1, elapsedMs: 400, kind: 'brush' } });
    game.button('gameSettings'); game.run(4000); game.text('Back');
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, BRUSH, PLATE, null], selected: 1, using: { slot: 1, elapsedMs: 400, kind: 'brush' } });
    game.run(4000);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, BRUSH, PLATE, null], selected: 1 });
  });

  it('pauses drying in the snack menu and refuses acquisition without replacing the active item', () => {
    const game = start({ room: 'school98', schoolArea: 'cafe', from: 'avlabariStreet',
      inventory: { slots: [TOWEL, PLATE, undefined, undefined], selected: 0 } });
    approachSchool(game, 'counter');
    game.text('Dry'); game.run(400); game.text(TEXTS.en.school.takeSnack); game.run(4000);
    game.text(TEXTS.en.inventory.items.apple);
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, PLATE, null, null], selected: 0, using: { slot: 0, elapsedMs: 400, kind: 'dry' } });
    game.text(TEXTS.en.bjj.close); game.run(1599);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 0, elapsedMs: 1999, kind: 'dry' } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, PLATE, null, null], selected: 0 });
  });

  it('allows the teacher to start a lesson while drying and preserves progress until the lesson closes', () => {
    const game = start({ room: 'school98', schoolArea: 'classroomA', from: 'avlabariStreet',
      inventory: { slots: [PLATE, TOWEL, undefined, undefined], selected: 1 } });
    game.clock().run(380 * 3000); game.run(20);
    approachSchool(game, 'teacher');
    game.text('Dry'); game.run(400); game.text(TEXTS.en.school.teacher);
    expect(game.words().some((words) => words.includes(TEXTS.en.school.activities[0].question))).toBe(true);
    game.run(4000);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, TOWEL, null, null], selected: 1, using: { slot: 1, elapsedMs: 400, kind: 'dry' } });
    game.text(TEXTS.en.bjj.close); game.run(1599);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 1, elapsedMs: 1999, kind: 'dry' } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, TOWEL, null, null], selected: 1 });
  });

  it('retains the same unfinished brush through an internal school door without crediting transition time', () => {
    const inventory = { slots: [PLATE, BRUSH, undefined, undefined], selected: 1 } as const;
    const game = start({ room: 'school98', schoolArea: 'cafe', from: 'avlabariStreet', inventory });
    approachSchool(game, 'hall');
    game.text('Brush teeth'); game.run(400); game.text(TEXTS.en.school.areas.hall);
    game.until(() => game.transitions.at(-1)?.data?.schoolArea === 'hall');
    expect(game.transitions.at(-1)?.data?.inventory).toEqual({ ...inventory, using: { slot: 1, elapsedMs: 400, kind: 'brush' } });
    game.run(2599);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 1, elapsedMs: 2999, kind: 'brush' } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, BRUSH, null, null], selected: 1 });
  });
});
});
