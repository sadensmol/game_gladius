import { matchesItemSource } from '../item-sources';
import { DISHES } from '../mcdonalds-order';
import { STORED, type ItemPart } from '../scenes/storage';

export function savedInventoryIsBound(): boolean {
  let text: string | null | undefined;
  try { text = globalThis.localStorage?.getItem('gladius.inventory'); }
  catch { return true; }
  if (text === null || text === undefined) return true;
  let record: unknown;
  try { record = JSON.parse(text); } catch { return false; }
  if (record === null || typeof record !== 'object' || Array.isArray(record) || Object.keys(record).some((key) => !['slots', 'selected', 'using'].includes(key))) return false;
  const slots: unknown = Reflect.get(record, 'slots');
  if (slots !== undefined && (!Array.isArray(slots) || slots.length !== 4)) return false;
  const sources = new Set<string>();
  for (const entry of Array.isArray(slots) ? slots : []) {
    if (entry === null || entry === undefined) continue;
    if (typeof entry !== 'object' || Array.isArray(entry) || Object.keys(entry).some((key) => key !== 'item' && key !== 'sourceId')) return false;
    const item: unknown = Reflect.get(entry, 'item');
    const source: unknown = Reflect.get(entry, 'sourceId');
    const core = (Object.keys(STORED) as (keyof typeof STORED)[]).find((kind): kind is ItemPart => kind !== 'kimono' && kind === item);
    if (core === undefined && !DISHES.some((dish) => dish === item)) return false;
    if (source !== undefined) {
      if (typeof source !== 'string' || sources.has(source) || core === undefined || !matchesItemSource(core, source)) return false;
      sources.add(source);
    }
  }
  return true;
}
