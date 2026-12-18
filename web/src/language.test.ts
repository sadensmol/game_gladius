import { afterEach, describe, expect, it, vi } from 'vitest';

import { type Language, LANGUAGES, loadLanguage, onLanguageChange, saveLanguage } from './language';
import { showPageLanguage, TEXTS } from './texts';
import { stubStorage } from './test-support/storage';

const STORAGE_KEY = 'gladius.language';

describe('game language storage and listeners', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lists languages in order and defaults to Georgian when empty, invalid, or blocked', () => {
    expect(LANGUAGES).toEqual(['ka', 'ru', 'uk', 'en']);
    stubStorage();
    expect(loadLanguage()).toBe('ka');

    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const invalid of ['de', '', 'KA', ' uk', '{"language":"uk"}', 'null']) {
      stubStorage({ [STORAGE_KEY]: invalid });
      expect(loadLanguage()).toBe('ka');
    }

    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('SecurityError'); },
      setItem: () => { throw new Error('SecurityError'); },
    });
    expect(loadLanguage()).toBe('ka');
  });

  it('saves, reloads, and notifies listeners even when storage throws', () => {
    const storage = stubStorage();
    const heard: Language[] = [];
    onLanguageChange((language) => heard.push(language));
    saveLanguage('en');
    expect(storage.getItem(STORAGE_KEY)).toBe('en');
    expect(loadLanguage()).toBe('en');

    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => { throw new Error('SecurityError'); },
    });
    saveLanguage('uk');
    expect(heard).toEqual(['en', 'uk']);
  });
});

describe('localized texts and page title', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it.each(LANGUAGES)('provides complete non-empty core, metro, dining, and household texts for %s', (code) => {
    const t = TEXTS[code];
    for (const key of ['languageName', 'subtitle', 'pageTitle', 'nameQuestion', 'ageQuestion', 'beltQuestion', 'floorQuestion', 'petQuestion', 'kimonoQuestion', 'petNameQuestion', 'ready'] as const) {
      expect(t[key].trim()).not.toBe('');
    }
    expect(t.train.trim()).not.toBe('');
    expect(Object.keys(t.stations)).toHaveLength(11);
    for (const station of Object.values(t.stations)) expect(station.trim()).not.toBe('');
    expect(Object.keys(t.mcdonalds.dishes)).toHaveLength(6);
    for (const dish of Object.values(t.mcdonalds.dishes)) expect(dish.trim()).not.toBe('');
    expect(t.inventory.dry.trim()).not.toBe('');
    expect(t.inventory.brush.trim()).not.toBe('');
    expect(t.inventory.items.toothbrush.trim()).not.toBe('');
  });

  it.each([
    { code: 'ka' as const, script: /[\u10a0-\u10ff]/ },
    { code: 'ru' as const, script: /[А-Яа-я]/ },
    { code: 'uk' as const, script: /[А-Яа-яІіЇїЄєҐґ]/ },
  ])('keeps native script labels without English fallback in %s', ({ code, script }) => {
    expect(TEXTS[code].inventory.dry).toMatch(script);
    expect(TEXTS[code].inventory.brush).toMatch(script);
    expect(TEXTS[code].inventory.items.toothbrush).toMatch(script);
  });

  it.each([
    { code: 'ka' as const, title: 'Gladius — BJJ ვარჯიში' },
    { code: 'uk' as const, title: 'Gladius — тренування BJJ' },
  ])('updates document lang and title for $code', ({ code, title }) => {
    const page = { documentElement: { lang: 'en' }, title: 'Gladius — BJJ training' };
    vi.stubGlobal('document', page);
    showPageLanguage(code);
    expect({ lang: page.documentElement.lang, title: page.title }).toEqual({ lang: code, title });
  });
});
