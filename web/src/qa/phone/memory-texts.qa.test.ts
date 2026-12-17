import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadInventory, saveInventory } from '../../inventory-memory';
import { TEXTS } from '../../texts';
import { APPLE, PHONE, PLATE, readSaved } from './phone-game';

vi.mock('phaser', () => ({ Scene: class {} }));
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('phone device records and language', () => {
  it('round trips a selected phone in a mixed save without adding viewer state', () => {
    const saved = { slots: [PLATE, null, PHONE, APPLE], selected: 2 };
    const inventory = readSaved(saved);
    expect(inventory).toEqual({ slots: [PLATE, undefined, PHONE, APPLE], selected: 2 });
    const writes = new Map<string, string>();
    vi.stubGlobal('localStorage', { setItem: (key: string, value: string) => writes.set(key, value), getItem: (key: string) => writes.get(key) ?? null });
    saveInventory(inventory);
    expect([...writes.keys()]).toEqual(['gladius.inventory']);
    expect(JSON.parse(writes.get('gladius.inventory') ?? 'null')).toEqual(saved);
    expect(loadInventory()).toEqual(inventory);
  });

  it('rejects duplicate and mismatched phone sources locally while preserving valid phone and food progress', () => {
    expect(readSaved({ slots: [PHONE, PHONE, { ...PHONE, sourceId: APPLE.sourceId }, APPLE], selected: 3, using: { slot: 3, elapsedMs: 400 } })).toEqual({
      slots: [PHONE, undefined, undefined, APPLE], selected: 3, using: { slot: 3, elapsedMs: 400 },
    });
    expect(readSaved({ slots: [PLATE, null, PHONE, APPLE], selected: 2, using: { slot: 2, elapsedMs: 400 } })).toEqual({
      slots: [PLATE, undefined, PHONE, APPLE], selected: 2,
    });
  });

  it('provides phone name and viewer actions in all four languages', () => {
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      const texts = TEXTS[language];
      expect(texts.inventory.items).toHaveProperty('phone', expect.stringMatching(/\S/));
      expect(texts).toHaveProperty('phone', { title: expect.stringMatching(/\S/), use: expect.stringMatching(/\S/), next: expect.stringMatching(/\S/) });
      if (language !== 'en') expect(Reflect.get(texts.inventory.items, 'phone')).not.toBe('Phone');
    }
  });

  it('provides a localized close-phone refusal instead of an absent notice', () => {
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      expect(TEXTS[language].notices).toHaveProperty('closePhone', expect.stringMatching(/\S/));
      if (language !== 'en') expect(Reflect.get(TEXTS[language].notices, 'closePhone')).not.toBe(Reflect.get(TEXTS.en.notices, 'closePhone'));
    }
  });
});
