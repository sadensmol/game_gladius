import type { Gender } from './character';

// shares of a grown man's speed and jump; vigor is the part of the age alone
export type CharacterAbilities = { readonly vigor: number; readonly speedShare: number; readonly jumpShare: number };

export function characterAbilities(_gender: Gender, _age: number): CharacterAbilities {
  return { vigor: 0, speedShare: 0, jumpShare: 0 };
}
