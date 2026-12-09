import { afterEach, describe, expect, it, vi } from 'vitest';

import { showPageLanguage, TEXTS } from './texts';

const CODES = ['ka', 'ru', 'uk', 'en'] as const;
const TEXT_NAMES = [
  'languageName',
  'subtitle',
  'pageTitle',
  'nameQuestion',
  'ageQuestion',
  'beltQuestion',
  'floorQuestion',
  'petQuestion',
  'kimonoQuestion',
  'petNameQuestion',
  'ready',
] as const;
// the labels the character setup screen showed before the language choice
const RUSSIAN_TODAY = {
  nameQuestion: 'Как зовут?',
  ageQuestion: 'Сколько лет?',
  beltQuestion: 'Какой пояс?',
  floorQuestion: 'Какой этаж?',
  petQuestion: 'Какое животное?',
  kimonoQuestion: 'Какое кимоно?',
  petNameQuestion: 'Как зовут питомца?',
  ready: 'Готово',
};
const UKRAINIAN_TITLE = 'Gladius — тренування BJJ';
const GEORGIAN_TITLE = 'Gladius — BJJ ვარჯიში';
const PAGE_BEFORE = { lang: 'en', title: 'Gladius — BJJ training' };

type Page = { documentElement: { lang: string }; title: string };

function page(): Page {
  const shown: Page = { documentElement: { lang: PAGE_BEFORE.lang }, title: PAGE_BEFORE.title };
  vi.stubGlobal('document', shown);
  return shown;
}

describe('game texts', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('has every text of the game, not empty, in Georgian, Russian, Ukrainian and English', () => {
    for (const code of CODES) {
      for (const name of TEXT_NAMES) {
        const text: unknown = TEXTS[code][name];
        expect(typeof text === 'string' ? text.trim() : text, `${code} ${name}`).not.toBe('');
        expect(typeof text, `${code} ${name}`).toBe('string');
      }
    }
  });

  it('keeps the Russian questions and the ready button of the character setup screen as they are today', () => {
    expect(TEXTS.ru).toMatchObject(RUSSIAN_TODAY);
  });
});

describe('page language', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sets the page language mark and the tab title of Ukrainian', () => {
    const shown = page();

    showPageLanguage('uk');

    expect({ lang: shown.documentElement.lang, title: shown.title }).toEqual({ lang: 'uk', title: UKRAINIAN_TITLE });
  });

  it('sets the page language mark and the tab title of Georgian, the default language', () => {
    const shown = page();

    showPageLanguage('ka');

    expect({ lang: shown.documentElement.lang, title: shown.title }).toEqual({ lang: 'ka', title: GEORGIAN_TITLE });
  });
});
