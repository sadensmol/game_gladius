export type Language = 'ka' | 'ru' | 'uk' | 'en';

export const LANGUAGES: readonly Language[] = [];

export const DEFAULT_LANGUAGE: Language = 'ru';

export function loadLanguage(): Language {
  return DEFAULT_LANGUAGE;
}

export function saveLanguage(_language: Language): void {}
