import { afterEach, describe, expect, it, vi } from 'vitest';

import { type Language, onLanguageChange, saveLanguage } from './language';

function listen(): Language[] {
  const heard: Language[] = [];
  onLanguageChange((language) => heard.push(language));
  return heard;
}

describe('a change of the game language', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('tells every listener the language that the player chose', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
    const first = listen();
    const second = listen();

    saveLanguage('ru');
    saveLanguage('en');

    expect(first, 'the first listener').toEqual(['ru', 'en']);
    expect(second, 'the second listener').toEqual(['ru', 'en']);
  });

  it('tells the listeners also when the device cannot save the language', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('SecurityError: the operation is insecure');
      },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const heard = listen();

    saveLanguage('uk');

    expect(heard).toEqual(['uk']);
  });
});
