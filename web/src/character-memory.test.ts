import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadCharacterDraft, saveCharacterDraft } from './character-memory';

const STORAGE_KEY = 'gladius.character';

describe('character memory', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reads no answers from a saved value that is not a record', () => {
    vi.stubGlobal('localStorage', { getItem: (key: string) => (key === STORAGE_KEY ? '5' : null) });

    expect(loadCharacterDraft()).toStrictEqual({});
  });

  it('reads no answers and saves nothing when the browser has no storage', () => {
    vi.stubGlobal('localStorage', undefined);

    expect(loadCharacterDraft()).toStrictEqual({});
    expect(() => saveCharacterDraft({ gender: 'girl' })).not.toThrow();
  });

  it('keeps the game going when the storage refuses to save', () => {
    vi.stubGlobal('localStorage', {
      setItem: () => {
        throw new Error('quota exceeded');
      },
    });

    expect(() => saveCharacterDraft({ gender: 'boy' })).not.toThrow();
  });
});
