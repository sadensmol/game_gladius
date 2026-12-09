import type { Belt, CharacterDraft, Gender, Kimono } from './character';

export type CharacterLook = {
  readonly outfit: Kimono;
  readonly belt: Belt;
  readonly hairColor: number;
  readonly beard: boolean;
  readonly braids: boolean;
  readonly heightShare: number;
};

export function characterLook(_gender: Gender, _draft: CharacterDraft): CharacterLook {
  return { outfit: 'none', belt: 'none', hairColor: 0, beard: false, braids: false, heightShare: 0 };
}
