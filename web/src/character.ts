import { type Station, trainStations } from './metro';

export type Gender = 'girl' | 'boy';

export type Belt = 'none' | 'white' | 'grey-white';

export type Floor = 1 | 2 | 3 | 4 | 5;

export type Pet = 'none' | 'cat' | 'dog' | 'rabbit';

export type KimonoColor = 'white' | 'blue' | 'light-blue' | 'black' | 'grey' | 'yellow' | 'orange' | 'red' | 'green' | 'pink';

export type Kimono = 'none' | KimonoColor;

export const AGE_MIN: number = 3;

export const AGE_MAX: number = 50;

export const ADULT_AGE: number = 18;

export const NAME_MAX_LENGTH: number = 20;

export const CHARACTER_REGISTRY_KEY = 'character';

export const GENDERS: readonly Gender[] = ['girl', 'boy'];

export const BELTS: readonly Belt[] = ['white', 'grey-white', 'none'];

export const FLOORS: readonly Floor[] = [1, 2, 3, 4, 5];

export const PETS: readonly Pet[] = ['cat', 'dog', 'rabbit', 'none'];

// the stops of the metro where the player can live
export const HOME_STOPS: readonly Station[] = [...new Set([...trainStations('firstTrain'), ...trainStations('secondTrain')])];

export const KIMONO_COLORS: readonly { readonly key: KimonoColor; readonly hex: number }[] = [
  { key: 'white', hex: 0xffffff },
  { key: 'blue', hex: 0x1f4fb4 },
  { key: 'light-blue', hex: 0x7ec8f0 },
  { key: 'black', hex: 0x2a2a2a },
  { key: 'grey', hex: 0x9a9a9a },
  { key: 'yellow', hex: 0xf2d43a },
  { key: 'orange', hex: 0xf28c28 },
  { key: 'red', hex: 0xd8342c },
  { key: 'green', hex: 0x2e9a4a },
  { key: 'pink', hex: 0xf08cc8 },
];

export type CharacterDraft = {
  readonly gender?: Gender;
  readonly name?: string;
  readonly age?: number;
  readonly belt?: Belt;
  readonly floor?: Floor;
  readonly pet?: Pet;
  readonly kimono?: Kimono;
  readonly petName?: string;
  readonly homeStop?: Station;
};

export type Character = {
  readonly gender: Gender;
  readonly name: string;
  readonly age: number;
  readonly belt: Belt;
  readonly floor: Floor;
  readonly kimono: Kimono;
  // Varketili without one
  readonly homeStop?: Station;
} & ({ readonly pet: 'none' } | { readonly pet: Exclude<Pet, 'none'>; readonly petName: string });

function typedName(name: string | undefined): string | undefined {
  const trimmed = name?.trim() ?? '';
  return trimmed.length > 0 && trimmed.length <= NAME_MAX_LENGTH ? trimmed : undefined;
}

export function completeCharacter(draft: CharacterDraft): Character | undefined {
  const { gender, age, belt, floor, pet, kimono, homeStop } = draft;
  const name = typedName(draft.name);
  if (gender === undefined || name === undefined || belt === undefined || pet === undefined || kimono === undefined) {
    return undefined;
  }
  if (age === undefined || !Number.isInteger(age) || age < AGE_MIN || age > AGE_MAX) {
    return undefined;
  }
  if (floor === undefined || !FLOORS.includes(floor)) {
    return undefined;
  }
  const answers = { gender, name, age, belt, floor, kimono, ...(homeStop === undefined ? {} : { homeStop }) };
  if (pet === 'none') {
    return { ...answers, pet };
  }
  const petName = typedName(draft.petName);
  return petName === undefined ? undefined : { ...answers, pet, petName };
}

export function homeStopOf({ homeStop }: { readonly homeStop?: Station }): Station {
  return homeStop ?? 'varketili';
}

export type MissingAnswer = 'gender' | 'name' | 'pet' | 'petName';

// the first one in the order of the setup screen; the other answers always have a default
export function missingAnswer({ gender, name, pet, petName }: CharacterDraft): MissingAnswer | undefined {
  if (gender === undefined) {
    return 'gender';
  }
  if (typedName(name) === undefined) {
    return 'name';
  }
  if (pet === undefined) {
    return 'pet';
  }
  return pet !== 'none' && typedName(petName) === undefined ? 'petName' : undefined;
}

export function withDefaultAnswers(draft: CharacterDraft): CharacterDraft {
  return {
    ...draft,
    belt: draft.belt ?? 'white',
    kimono: draft.kimono ?? 'black',
    floor: draft.floor ?? 1,
    age: draft.age ?? 8,
  };
}
