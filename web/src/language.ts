export type Language = 'ka' | 'ru' | 'uk' | 'en';

export const LANGUAGES: readonly Language[] = ['ka', 'ru', 'uk', 'en'];

export const DEFAULT_LANGUAGE: Language = 'ka';

const STORAGE_KEY = 'gladius.language';

const changeListeners: ((language: Language) => void)[] = [];

export function loadLanguage(): Language {
  let saved: string | null;
  try {
    saved = globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  } catch (error) {
    console.warn('cannot read the saved language', error);
    return DEFAULT_LANGUAGE;
  }
  if (saved === null) {
    return DEFAULT_LANGUAGE;
  }
  const language = LANGUAGES.find((known) => known === saved);
  if (language === undefined) {
    console.warn(`the saved language ${JSON.stringify(saved)} is not one of the game languages`);
    return DEFAULT_LANGUAGE;
  }
  return language;
}

export function saveLanguage(language: Language): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, language);
  } catch (error) {
    console.warn('cannot save the language', error);
  }
  for (const listener of changeListeners) {
    listener(language);
  }
}

export function onLanguageChange(listener: (language: Language) => void): void {
  changeListeners.push(listener);
}
