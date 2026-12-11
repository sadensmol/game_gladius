import { AGE_MAX, AGE_MIN, BELTS, type CharacterDraft, FLOORS, GENDERS, HOME_STOPS, KIMONO_COLORS, type Kimono, NAME_MAX_LENGTH, PETS } from './character';

const STORAGE_KEY = 'gladius.character';

const KIMONOS: readonly Kimono[] = ['none', ...KIMONO_COLORS.map((color) => color.key)];

function oneOf<T>(allowed: readonly T[], value: unknown): T | undefined {
  return allowed.find((item) => item === value);
}

export function loadCharacterDraft(): CharacterDraft {
  let saved: string | null;
  try {
    saved = globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  } catch (error) {
    console.warn('cannot read the saved character answers', error);
    return {};
  }
  if (saved === null) {
    return {};
  }
  let record: unknown;
  try {
    record = JSON.parse(saved);
  } catch (error) {
    console.warn('cannot parse the saved character answers', error);
    return {};
  }
  if (typeof record !== 'object' || record === null) {
    return {};
  }
  const field = (key: keyof CharacterDraft): unknown => Reflect.get(record, key);
  const name = field('name');
  const age = field('age');
  const pet = oneOf(PETS, field('pet'));
  const petName = field('petName');
  return {
    gender: oneOf(GENDERS, field('gender')),
    name: typeof name === 'string' && name.length <= NAME_MAX_LENGTH ? name : undefined,
    age: typeof age === 'number' && Number.isInteger(age) && age >= AGE_MIN && age <= AGE_MAX ? age : undefined,
    belt: oneOf(BELTS, field('belt')),
    floor: oneOf(FLOORS, field('floor')),
    pet,
    kimono: oneOf(KIMONOS, field('kimono')),
    homeStop: oneOf(HOME_STOPS, field('homeStop')),
    petName: pet !== undefined && pet !== 'none' && typeof petName === 'string' && petName.length <= NAME_MAX_LENGTH ? petName : undefined,
  };
}

export function saveCharacterDraft(draft: CharacterDraft): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch (error) {
    console.warn('cannot save the character answers', error);
  }
}
