export type Gender = 'girl' | 'boy';

export type Belt = 'none' | 'white' | 'grey-white';

export type Floor = 1 | 2 | 3 | 4 | 5;

export type Pet = 'none' | 'cat' | 'dog' | 'rabbit';

export type KimonoColor = 'white' | 'blue' | 'light-blue' | 'black' | 'grey' | 'yellow' | 'orange' | 'red' | 'green' | 'pink';

export type Kimono = 'none' | KimonoColor;

export const AGE_MIN: number = 0;

export const AGE_MAX: number = 0;

export const NAME_MAX_LENGTH: number = 0;

export const GENDERS: readonly Gender[] = [];

export const BELTS: readonly Belt[] = [];

export const FLOORS: readonly Floor[] = [];

export const PETS: readonly Pet[] = [];

export const KIMONO_COLORS: readonly { readonly key: KimonoColor; readonly hex: number }[] = [];

export type CharacterDraft = {
  readonly gender?: Gender;
  readonly name?: string;
  readonly age?: number;
  readonly belt?: Belt;
  readonly floor?: Floor;
  readonly pet?: Pet;
  readonly kimono?: Kimono;
  readonly petName?: string;
};

export type Character = {
  readonly gender: Gender;
  readonly name: string;
  readonly age: number;
  readonly belt: Belt;
  readonly floor: Floor;
  readonly kimono: Kimono;
} & ({ readonly pet: 'none' } | { readonly pet: Exclude<Pet, 'none'>; readonly petName: string });

export function completeCharacter(_draft: CharacterDraft): Character | undefined {
  return undefined;
}
