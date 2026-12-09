import type { Language } from './language';

export type Texts = {
  readonly languageName: string;
  readonly subtitle: string;
  readonly pageTitle: string;
  readonly nameQuestion: string;
  readonly ageQuestion: string;
  readonly beltQuestion: string;
  readonly floorQuestion: string;
  readonly petQuestion: string;
  readonly kimonoQuestion: string;
  readonly petNameQuestion: string;
  readonly ready: string;
};

const EMPTY_TEXTS: Texts = {
  languageName: '',
  subtitle: '',
  pageTitle: '',
  nameQuestion: '',
  ageQuestion: '',
  beltQuestion: '',
  floorQuestion: '',
  petQuestion: '',
  kimonoQuestion: '',
  petNameQuestion: '',
  ready: '',
};

export const TEXTS: Readonly<Record<Language, Texts>> = { ka: EMPTY_TEXTS, ru: EMPTY_TEXTS, uk: EMPTY_TEXTS, en: EMPTY_TEXTS };

export function showPageLanguage(_language: Language): void {}
