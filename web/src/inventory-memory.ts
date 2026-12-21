import { emptyInventory, type Inventory, type InventoryEntry, WATER_BOTTLE_SIPS } from './inventory';
import { matchesItemSource } from './item-sources';
import { DISHES, EATING_MS } from './mcdonalds-order';
import { isFood } from './scenes/eating';
import { STORED } from './scenes/storage';

export function loadInventory(): Inventory {
  try {
    const raw = globalThis.localStorage?.getItem('gladius.inventory');
    if (raw === undefined || raw === null) return emptyInventory();
    const record: unknown = JSON.parse(raw);
    if (typeof record !== 'object' || record === null || Array.isArray(record)) return emptyInventory();
    const input: unknown = Reflect.get(record, 'slots');
    const seen = new Set<string>();
    const entryAt = (index: number): InventoryEntry | undefined => {
      const entry: unknown = Array.isArray(input) ? input[index] : undefined;
      if (typeof entry !== 'object' || entry === null) return undefined;
      const item: unknown = Reflect.get(entry, 'item');
      const sourceId: unknown = Reflect.get(entry, 'sourceId');
      const stored = (Object.keys(STORED) as (keyof typeof STORED)[]).find((key) => key !== 'kimono' && key !== 'schoolUniform' && key === item);
      const dish = DISHES.find((key) => key === item);
      if ((stored === undefined && dish === undefined) || stored === 'kimono' || stored === 'schoolUniform') return undefined;
      if (sourceId !== undefined) {
        if (typeof sourceId !== 'string' || seen.has(sourceId)) return undefined;
        if (stored === undefined || !matchesItemSource(stored, sourceId)) return undefined;
        seen.add(sourceId);
      }
      const kind = stored ?? dish;
      if (kind === undefined) return undefined;
      if (kind === 'waterBottle') {
        if (sourceId !== 'kitchen.fridge.waterBottle' && sourceId !== 'varketiliShop.water') return undefined;
        const remainingSips: unknown = Reflect.get(entry, 'remainingSips');
        return { item: kind, sourceId, remainingSips: typeof remainingSips === 'number' && Number.isInteger(remainingSips) && remainingSips >= 0 && remainingSips <= WATER_BOTTLE_SIPS ? remainingSips : 0 };
      }
      return { item: kind, ...(typeof sourceId === 'string' ? { sourceId } : {}) };
    };
    const slots: Inventory['slots'] = [entryAt(0), entryAt(1), entryAt(2), entryAt(3)];
    const selected = ([0, 1, 2, 3] as const).find((slot) => slot === Reflect.get(record, 'selected') && slots[slot] !== undefined);
    const inputUse: unknown = Reflect.get(record, 'using');
    let using: Inventory['using'];
    if (typeof inputUse === 'object' && inputUse !== null && selected !== undefined) {
      const elapsedMs: unknown = Reflect.get(inputUse, 'elapsedMs');
      const kind: unknown = Reflect.get(inputUse, 'kind');
      const entry = slots[selected];
      if (Reflect.get(inputUse, 'slot') === selected && entry !== undefined && typeof elapsedMs === 'number' && Number.isFinite(elapsedMs) && elapsedMs >= 0) {
        if (kind === undefined && isFood(entry.item) && elapsedMs < EATING_MS) using = { slot: selected, elapsedMs };
        else if (kind === 'dry' && entry.item === 'towel' && elapsedMs < 2000) using = { slot: selected, elapsedMs, kind };
        else if (kind === 'brush' && entry.item === 'toothbrush' && elapsedMs < 3000) using = { slot: selected, elapsedMs, kind };
      }
    }
    const storedWater: unknown = Reflect.get(record, 'storedWaterSips');
    const storedWaterSips = typeof storedWater === 'number' && Number.isInteger(storedWater) && storedWater >= 0 && storedWater <= WATER_BOTTLE_SIPS ? storedWater : 0;
    return { slots, ...(selected === undefined ? {} : { selected }), ...(using === undefined ? {} : { using }),
      ...(storedWater === undefined || storedWaterSips === WATER_BOTTLE_SIPS || slots.some((entry) => entry?.item === 'waterBottle' && entry.sourceId === 'kitchen.fridge.waterBottle') ? {} : { storedWaterSips }) };
  } catch (error) {
    console.warn('cannot read the saved inventory', error);
    return emptyInventory();
  }
}

type SavedInventoryEntry = { readonly item: InventoryEntry['item']; readonly sourceId?: string; readonly remainingSips?: number };

function toSavedEntry(entry: InventoryEntry | undefined): SavedInventoryEntry | undefined {
  if (entry === undefined) return undefined;
  return { item: entry.item, ...(entry.sourceId === undefined ? {} : { sourceId: entry.sourceId }),
    ...(entry.item === 'waterBottle' && entry.remainingSips !== 0 ? { remainingSips: entry.remainingSips } : {}) };
}

export function saveInventory(inventory: Inventory): void {
  try {
    globalThis.localStorage?.setItem?.('gladius.inventory', JSON.stringify({
      ...(inventory.slots.some((entry) => entry !== undefined) ? { slots: inventory.slots.map(toSavedEntry) } : {}),
      ...(inventory.selected === undefined ? {} : { selected: inventory.selected }),
      ...(inventory.using === undefined ? {} : { using: inventory.using }),
      ...(inventory.storedWaterSips === undefined || inventory.storedWaterSips === WATER_BOTTLE_SIPS || inventory.slots.some((entry) => entry?.item === 'waterBottle' && entry.sourceId === 'kitchen.fridge.waterBottle') ? {} : { storedWaterSips: inventory.storedWaterSips }),
    }));
  } catch (error) {
    console.warn('cannot save the inventory', error);
  }
}
