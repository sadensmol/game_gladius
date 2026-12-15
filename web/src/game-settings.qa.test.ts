import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadGameSettings, saveGameSettings } from './game-settings';
import { TEXTS } from './texts';

const SETTINGS = 'gladius.settings';
const CHARACTER = 'gladius.character';
const LANGUAGE = 'gladius.language';
let stored: Map<string, string>;

beforeEach(() => {
  stored = new Map([[CHARACTER, '{"name":"Nika","age":8}'], [LANGUAGE, 'uk']]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('TECH-138 saved audio choices', () => {
  it('defaults both channels on for a new player', () => {
    expect(loadGameSettings()).toEqual({ musicEnabled: true, sfxEnabled: true });
  });

  it('round trips all four channel choices without touching character or language', () => {
    for (const musicEnabled of [true, false]) {
      for (const sfxEnabled of [true, false]) {
        saveGameSettings({ musicEnabled, sfxEnabled });
        expect(stored.get(SETTINGS), 'a separate settings record').toBeDefined();
        expect(loadGameSettings()).toEqual({ musicEnabled, sfxEnabled });
        expect(stored.get(CHARACTER)).toBe('{"name":"Nika","age":8}');
        expect(stored.get(LANGUAGE)).toBe('uk');
      }
    }
  });

  it('rejects corrupt records and defaults invalid fields independently', () => {
    for (const raw of ['{broken', 'null', '[]', '42', '{"musicEnabled":"false","sfxEnabled":0}']) {
      stored.set(SETTINGS, raw);
      expect(loadGameSettings(), raw).toEqual({ musicEnabled: true, sfxEnabled: true });
    }
    stored.set(SETTINGS, '{"musicEnabled":false,"sfxEnabled":"false","extra":true}');
    expect(loadGameSettings()).toEqual({ musicEnabled: false, sfxEnabled: true });
    stored.set(SETTINGS, '{"sfxEnabled":false}');
    expect(loadGameSettings()).toEqual({ musicEnabled: true, sfxEnabled: false });
  });

  it('uses playable defaults when storage access is denied', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new DOMException('Denied', 'SecurityError'); },
      setItem: () => { throw new DOMException('Full', 'QuotaExceededError'); },
    });
    expect(() => saveGameSettings({ musicEnabled: false, sfxEnabled: true })).not.toThrow();
    expect(loadGameSettings()).toEqual({ musicEnabled: true, sfxEnabled: true });
  });
});

describe('TECH-138 settings vocabulary', () => {
  it('provides independent channel labels and return text in English', () => {
    expect(TEXTS.en).toMatchObject({
      gameSettings: expect.stringMatching(/\S/), music: expect.stringMatching(/\S/),
      soundEffects: expect.stringMatching(/\S/), on: expect.stringMatching(/\S/),
      off: expect.stringMatching(/\S/), back: expect.stringMatching(/\S/),
    });
  });

  it('provides settings vocabulary in Georgian Russian and Ukrainian without an English fallback', () => {
    for (const language of ['ka', 'ru', 'uk'] as const) {
      expect(TEXTS[language], language).toMatchObject({
        gameSettings: expect.stringMatching(/[^\x00-\x7f]/), music: expect.stringMatching(/[^\x00-\x7f]/),
        soundEffects: expect.stringMatching(/[^\x00-\x7f]/), on: expect.stringMatching(/\S/),
        off: expect.stringMatching(/\S/), back: expect.stringMatching(/[^\x00-\x7f]/),
      });
    }
  });
});
