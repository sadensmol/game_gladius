import { afterEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGES, loadLanguage, saveLanguage } from './language';

const STORAGE_KEY = 'gladius.language';
const NOT_A_LANGUAGE = ['de', '', 'KA', ' uk', '{"language":"uk"}', 'null'];

// a Map-backed Storage, as strict as the browser's: absent keys read as null, values are kept as strings
class DeviceStorage {
  readonly items = new Map<string, string>();

  get length(): number {
    return this.items.size;
  }

  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, String(value));
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }

  clear(): void {
    this.items.clear();
  }
}

// a browser with blocked site data throws on every access to the storage
class BlockedStorage extends DeviceStorage {
  override getItem(_key: string): string | null {
    throw new Error('SecurityError: the operation is insecure');
  }

  override setItem(_key: string, _value: string): void {
    throw new Error('SecurityError: the operation is insecure');
  }
}

function deviceWith(saved?: string): DeviceStorage {
  const storage = new DeviceStorage();
  if (saved !== undefined) {
    storage.setItem(STORAGE_KEY, saved);
  }
  vi.stubGlobal('localStorage', storage);
  return storage;
}

describe('game language', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lists the four languages in the order of the buttons: Georgian, Russian, Ukrainian, English', () => {
    expect(LANGUAGES).toEqual(['ka', 'ru', 'uk', 'en']);
  });

  it('gives Georgian on a first launch, when nothing is saved', () => {
    deviceWith();

    expect(loadLanguage()).toBe('ka');
  });

  it('gives back the language saved on this device at a new launch', () => {
    deviceWith('uk');

    expect(loadLanguage()).toBe('uk');
  });

  it('saves the chosen language on this device under its own name, and reads it back', () => {
    const storage = deviceWith();

    saveLanguage('en');

    expect(storage.getItem(STORAGE_KEY), 'the saved language').toBe('en');
    expect(loadLanguage()).toBe('en');
  });

  it('gives Georgian when the saved value is not one of the four languages', () => {
    for (const saved of NOT_A_LANGUAGE) {
      deviceWith(saved);
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);

      expect(loadLanguage(), `saved value ${JSON.stringify(saved)}`).toBe('ka');
    }
  });

  it('gives Georgian and does not throw when the device storage cannot be read', () => {
    vi.stubGlobal('localStorage', new BlockedStorage());
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    let language: unknown;
    expect(() => {
      language = loadLanguage();
    }, 'reading a blocked storage').not.toThrow();
    expect(language).toBe('ka');
  });
});
