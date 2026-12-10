import { ADULT_AGE, AGE_MIN, type Belt, type CharacterDraft, type Gender, type Kimono } from './character';

export type AgeDetail = 'cheeks' | 'tooth-gap' | 'headband' | 'laugh-lines' | 'stubble' | 'beard' | 'braids' | 'ponytail' | 'bun';

export type CharacterLook = {
  readonly outfit: Kimono;
  readonly belt: Belt;
  readonly hairColor: number;
  readonly beardColor: number;
  readonly details: readonly AgeDetail[];
  readonly beard: boolean;
  readonly braids: boolean;
  readonly heightShare: number;
};

const GREYING_START_AGE = 30;
const FULL_GREY_AGE = 50;
const YOUNGEST_HEIGHT_SHARE = 0.6;
const GREY_HAIR = 0xb8b8b8;
const OWN_HAIR: Readonly<Record<Gender, number>> = { girl: 0x7a4a26, boy: 0x3b2a1e };

function mixColors(from: number, to: number, share: number): number {
  let mixed = 0;
  for (const shift of [16, 8, 0]) {
    const start = (from >> shift) & 0xff;
    const end = (to >> shift) & 0xff;
    mixed |= Math.round(start + (end - start) * share) << shift;
  }
  return mixed;
}

function hairColor(gender: Gender, age: number | undefined): number {
  if (age === undefined || age <= GREYING_START_AGE) {
    return OWN_HAIR[gender];
  }
  const greyShare = Math.min(age - GREYING_START_AGE, FULL_GREY_AGE - GREYING_START_AGE) / (FULL_GREY_AGE - GREYING_START_AGE);
  return mixColors(OWN_HAIR[gender], GREY_HAIR, greyShare);
}

export function characterLook(gender: Gender, draft: CharacterDraft): CharacterLook {
  const { age } = draft;
  const grown = age !== undefined && age >= ADULT_AGE;
  const heightShare =
    age === undefined
      ? 1
      : YOUNGEST_HEIGHT_SHARE + ((1 - YOUNGEST_HEIGHT_SHARE) * (Math.min(age, ADULT_AGE) - AGE_MIN)) / (ADULT_AGE - AGE_MIN);
  return {
    outfit: draft.kimono ?? 'white',
    belt: draft.belt ?? 'none',
    hairColor: hairColor(gender, age),
    beardColor: 0,
    details: [],
    beard: gender === 'boy' && grown,
    braids: gender === 'girl' && !grown,
    heightShare,
  };
}
