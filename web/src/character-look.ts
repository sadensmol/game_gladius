import { ADULT_AGE, AGE_MIN, type Belt, type CharacterDraft, type Gender, type Kimono } from './character';

export type AgeDetail = 'cheeks' | 'smile' | 'headband' | 'laugh-lines' | 'stubble' | 'beard' | 'braids' | 'ponytail' | 'bun';

export type CharacterLook = {
  readonly outfit: Kimono;
  readonly belt: Belt;
  readonly hairColor: number;
  readonly beardColor: number;
  readonly details: readonly AgeDetail[];
  readonly heightShare: number;
};

const HAIR_GREYING_START_AGE = 40;
const BEARD_GREYING_START_AGE = 45;
const FULL_GREY_AGE = 50;
// the beard greys last: it is only half grey when the hair is fully grey
const BEARD_FULL_GREY_SHARE = 0.5;
const YOUNGEST_HEIGHT_SHARE = 0.6;
const GREY_HAIR = 0xb8b8b8;
const OWN_HAIR: Readonly<Record<Gender, number>> = { girl: 0x7a4a26, boy: 0x3b2a1e };

type AgeGroup = { readonly firstAge: number } & Readonly<Record<Gender, readonly AgeDetail[]>>;

const NO_AGE_DETAILS: Readonly<Record<Gender, readonly AgeDetail[]>> = { girl: ['braids'], boy: [] };

// oldest first
const AGE_GROUPS: readonly AgeGroup[] = [
  { firstAge: 45, girl: ['bun', 'laugh-lines'], boy: ['beard', 'laugh-lines'] },
  { firstAge: 30, girl: ['bun'], boy: ['beard'] },
  { firstAge: ADULT_AGE, girl: ['ponytail'], boy: ['stubble'] },
  { firstAge: 13, girl: ['braids', 'headband'], boy: ['headband'] },
  { firstAge: 6, girl: ['braids', 'smile'], boy: ['smile'] },
  { firstAge: AGE_MIN, girl: ['braids', 'cheeks', 'smile'], boy: ['cheeks', 'smile'] },
];

function ageDetails(gender: Gender, age: number | undefined): readonly AgeDetail[] {
  const group = age === undefined ? undefined : AGE_GROUPS.find(({ firstAge }) => age >= firstAge);
  return (group ?? NO_AGE_DETAILS)[gender];
}

export function mixColors(from: number, to: number, share: number): number {
  let mixed = 0;
  for (const shift of [16, 8, 0]) {
    const start = (from >> shift) & 0xff;
    const end = (to >> shift) & 0xff;
    mixed |= Math.round(start + (end - start) * share) << shift;
  }
  return mixed;
}

function greyingShare(age: number | undefined, startAge: number): number {
  if (age === undefined || age <= startAge) {
    return 0;
  }
  return Math.min(age - startAge, FULL_GREY_AGE - startAge) / (FULL_GREY_AGE - startAge);
}

export function characterLook(gender: Gender, draft: CharacterDraft): CharacterLook {
  const { age } = draft;
  const heightShare =
    age === undefined
      ? 1
      : YOUNGEST_HEIGHT_SHARE + ((1 - YOUNGEST_HEIGHT_SHARE) * (Math.min(age, ADULT_AGE) - AGE_MIN)) / (ADULT_AGE - AGE_MIN);
  return {
    outfit: draft.kimono ?? 'white',
    belt: draft.belt ?? 'none',
    hairColor: mixColors(OWN_HAIR[gender], GREY_HAIR, greyingShare(age, HAIR_GREYING_START_AGE)),
    beardColor: mixColors(OWN_HAIR[gender], GREY_HAIR, BEARD_FULL_GREY_SHARE * greyingShare(age, BEARD_GREYING_START_AGE)),
    details: ageDetails(gender, age),
    heightShare,
  };
}
