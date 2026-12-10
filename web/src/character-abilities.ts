import { ADULT_AGE, AGE_MAX, AGE_MIN, type Gender } from './character';

// shares of a grown man's speed and jump; vigor is the part of the age alone
export type CharacterAbilities = { readonly vigor: number; readonly speedShare: number; readonly jumpShare: number };

const LAST_FULL_VIGOR_AGE = 40;
const YOUNGEST_VIGOR = 0.5;
const OLDEST_VIGOR = 0.25;
const SPEED_SHARES: Readonly<Record<Gender, number>> = { girl: 1.15, boy: 1 };
const JUMP_SHARES: Readonly<Record<Gender, number>> = { girl: 0.8, boy: 1 };

function vigorAt(age: number): number {
  if (age < ADULT_AGE) {
    return YOUNGEST_VIGOR + ((1 - YOUNGEST_VIGOR) * (age - AGE_MIN)) / (ADULT_AGE - AGE_MIN);
  }
  if (age <= LAST_FULL_VIGOR_AGE) {
    return 1;
  }
  return 1 - ((1 - OLDEST_VIGOR) * (age - LAST_FULL_VIGOR_AGE)) / (AGE_MAX - LAST_FULL_VIGOR_AGE);
}

export function characterAbilities(gender: Gender, age: number): CharacterAbilities {
  const vigor = vigorAt(age);
  return { vigor, speedShare: SPEED_SHARES[gender] * vigor, jumpShare: JUMP_SHARES[gender] * vigor };
}
