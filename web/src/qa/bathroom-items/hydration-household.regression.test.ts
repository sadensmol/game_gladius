import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { advanceItemUse, drinkWater, type Inventory, refillWaterBottle, startHouseholdUse, takeItem } from '../../inventory';
import { loadInventory, saveInventory } from '../../inventory-memory';
import { onNotice } from '../../notices';
import { installActualSessions, sessionFrame, socketForNewGame, startActualGame } from '../inventory/actual-integration-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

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
