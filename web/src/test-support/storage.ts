import { vi } from 'vitest';

export class MemoryStorage implements Storage {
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

export function stubStorage(initial: Readonly<Record<string, string>> = {}): MemoryStorage {
  const storage = new MemoryStorage();
  for (const [k, v] of Object.entries(initial)) {
    storage.setItem(k, v);
  }
  vi.stubGlobal('localStorage', storage);
  return storage;
}
