import { describe, expect, it } from 'vitest';

import {
  AGE_MAX,
  AGE_MIN,
  BELTS,
  type CharacterDraft,
  completeCharacter,
  FLOORS,
  type Floor,
  GENDERS,
  KIMONO_COLORS,
  NAME_MAX_LENGTH,
  PETS,
} from './character';

const NAME = 'Аня';
const PET_NAME = 'Мурка';
const AGE = 7;
const FLOOR: Floor = 3;
const NAME_OF_20 = 'Александра Ивановна1';
const NAME_OF_21 = 'Александра Ивановна12';
const KIMONO_ORDER = ['white', 'blue', 'light-blue', 'black', 'grey', 'yellow', 'orange', 'red', 'green', 'pink'];
const WHITE_TINT = 0xffffff;
const MAX_TINT = 0xffffff;

const COMPLETE: CharacterDraft = {
  gender: 'girl',
  name: NAME,
  age: AGE,
  belt: 'white',
  floor: FLOOR,
  pet: 'cat',
  kimono: 'blue',
  petName: PET_NAME,
};

const COMPLETE_CHARACTER = {
  gender: 'girl',
  name: NAME,
  age: AGE,
  belt: 'white',
  floor: FLOOR,
  pet: 'cat',
  kimono: 'blue',
  petName: PET_NAME,
};

const NO_PET: CharacterDraft = { gender: 'boy', name: NAME, age: AGE, belt: 'none', floor: FLOOR, pet: 'none', kimono: 'none' };

function without(draft: CharacterDraft, field: keyof CharacterDraft): CharacterDraft {
  const { [field]: _dropped, ...rest } = draft;
  return rest;
}

function expectAccepted(draft: CharacterDraft, what: string): void {
  expect(completeCharacter(draft), `${what} is a complete character`).toBeDefined();
}

function expectRefused(draft: CharacterDraft, what: string): void {
  expect(completeCharacter(draft), `${what} is not a complete character`).toBeUndefined();
}

describe('completeCharacter: every row answered (AC10)', () => {
  it('turns a draft with every row answered into the character with those answers', () => {
    expect(completeCharacter(COMPLETE)).toStrictEqual(COMPLETE_CHARACTER);
  });

  it('refuses a draft that misses any one row, while the same draft with that row is accepted', () => {
    expectAccepted(COMPLETE, 'the complete draft');

    for (const field of ['gender', 'name', 'age', 'belt', 'floor', 'pet', 'kimono'] as const) {
      expectRefused(without(COMPLETE, field), `the draft without ${field}`);
    }
  });
});

describe('completeCharacter: girl or boy (AC2)', () => {
  it('offers exactly girl and boy, and keeps the chosen one', () => {
    expect(GENDERS).toEqual(['girl', 'boy']);

    for (const gender of ['girl', 'boy'] as const) {
      expect(completeCharacter({ ...COMPLETE, gender })?.gender, `gender ${gender}`).toBe(gender);
    }
  });

  it('refuses a draft with no gender chosen, while the same draft with a gender is accepted', () => {
    expectAccepted(COMPLETE, 'the draft with a girl');

    expectRefused(without(COMPLETE, 'gender'), 'the draft with no gender');
  });
});

describe('completeCharacter: name (AC3)', () => {
  it('keeps the typed name without the spaces around it', () => {
    expect(completeCharacter({ ...COMPLETE, name: `  ${NAME}  ` })?.name).toBe(NAME);
  });

  it('accepts a name of exactly 20 characters, also with spaces around it', () => {
    expect(NAME_MAX_LENGTH).toBe(20);
    expect(NAME_OF_20).toHaveLength(20);

    expect(completeCharacter({ ...COMPLETE, name: NAME_OF_20 })?.name).toBe(NAME_OF_20);
    expect(completeCharacter({ ...COMPLETE, name: ` ${NAME_OF_20} ` })?.name).toBe(NAME_OF_20);
  });

  it('refuses a name of 21 characters, while 20 characters are accepted', () => {
    expect(NAME_OF_21).toHaveLength(21);
    expectAccepted({ ...COMPLETE, name: NAME_OF_20 }, 'a name of 20 characters');

    expectRefused({ ...COMPLETE, name: NAME_OF_21 }, 'a name of 21 characters');
  });

  it('refuses an empty name and a name of only spaces, while a real name is accepted', () => {
    expectAccepted({ ...COMPLETE, name: NAME }, `the name ${NAME}`);

    expectRefused({ ...COMPLETE, name: '' }, 'an empty name');
    expectRefused({ ...COMPLETE, name: '   ' }, 'a name of only spaces');
    expectRefused({ ...COMPLETE, name: '\t \n' }, 'a name of only white space');
  });
});

describe('completeCharacter: age (AC4)', () => {
  it('allows ages from 3 to 50 and keeps the chosen age', () => {
    expect(AGE_MIN).toBe(3);
    expect(AGE_MAX).toBe(50);

    expect(completeCharacter({ ...COMPLETE, age: AGE })?.age).toBe(AGE);
  });

  it('accepts the youngest age 3 and the oldest age 50', () => {
    expect(completeCharacter({ ...COMPLETE, age: 3 })?.age).toBe(3);
    expect(completeCharacter({ ...COMPLETE, age: 50 })?.age).toBe(50);
  });

  it('refuses an age below 3, above 50 or not a whole year, while age 7 is accepted', () => {
    expectAccepted({ ...COMPLETE, age: AGE }, 'age 7');

    for (const age of [2, 51, 0, -1, 7.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expectRefused({ ...COMPLETE, age }, `age ${age}`);
    }
  });
});

describe('completeCharacter: belt (AC5)', () => {
  it('offers white, grey-white and no belt, and keeps the chosen belt', () => {
    expect(BELTS).toHaveLength(3);
    expect(BELTS).toEqual(expect.arrayContaining(['white', 'grey-white', 'none']));

    for (const belt of ['white', 'grey-white'] as const) {
      expect(completeCharacter({ ...COMPLETE, belt })?.belt, `belt ${belt}`).toBe(belt);
    }
  });

  it('counts "no belt" as an answer, while a draft with no belt answer is refused', () => {
    expect(completeCharacter({ ...COMPLETE, belt: 'none' })?.belt).toBe('none');

    expectRefused(without(COMPLETE, 'belt'), 'the draft with no belt answer');
  });
});

describe('completeCharacter: floor (AC6)', () => {
  it('offers floors 1 to 5 in order and keeps the chosen floor', () => {
    expect(FLOORS).toEqual([1, 2, 3, 4, 5]);

    expect(completeCharacter({ ...COMPLETE, floor: FLOOR })?.floor).toBe(FLOOR);
  });

  it('accepts the lowest floor 1 and the highest floor 5', () => {
    expect(completeCharacter({ ...COMPLETE, floor: 1 })?.floor).toBe(1);
    expect(completeCharacter({ ...COMPLETE, floor: 5 })?.floor).toBe(5);
  });

  it('refuses a floor below 1, above 5 or not whole, while floor 3 is accepted', () => {
    expectAccepted({ ...COMPLETE, floor: FLOOR }, 'floor 3');

    for (const outside of [0, 6, 2.5, -1]) {
      expectRefused({ ...COMPLETE, floor: outside as Floor }, `floor ${outside}`);
    }
  });
});

describe('completeCharacter: pet (AC7)', () => {
  it('offers cat, dog, rabbit and no pet, and keeps the chosen animal with its name', () => {
    expect(PETS).toHaveLength(4);
    expect(PETS).toEqual(expect.arrayContaining(['cat', 'dog', 'rabbit', 'none']));

    for (const pet of ['cat', 'dog', 'rabbit'] as const) {
      expect(completeCharacter({ ...COMPLETE, pet, petName: PET_NAME }), `pet ${pet}`).toMatchObject({ pet, petName: PET_NAME });
    }
  });

  it('counts "no pet" as an answer that needs no pet name', () => {
    expect(completeCharacter(NO_PET)).toStrictEqual({ ...NO_PET });
  });
});

describe('completeCharacter: kimono (AC8)', () => {
  it('offers ten distinct kimono colors in the order of the drawing, white untinted, and keeps the chosen kimono', () => {
    expect(KIMONO_COLORS.map((c) => c.key)).toEqual(KIMONO_ORDER);
    const tints = KIMONO_COLORS.map((c) => c.hex);
    expect(new Set(tints).size, 'every kimono color has its own tint').toBe(KIMONO_ORDER.length);
    for (const tint of tints) {
      expect(Number.isInteger(tint) && tint >= 0 && tint <= MAX_TINT, `tint ${tint} is an RGB number`).toBe(true);
    }
    expect(KIMONO_COLORS.find((c) => c.key === 'white')?.hex).toBe(WHITE_TINT);

    for (const kimono of ['white', 'blue', 'light-blue', 'black', 'grey', 'yellow', 'orange', 'red', 'green', 'pink'] as const) {
      expect(completeCharacter({ ...COMPLETE, kimono })?.kimono, `kimono ${kimono}`).toBe(kimono);
    }
  });

  it('counts "no kimono" as an answer', () => {
    expect(completeCharacter({ ...COMPLETE, kimono: 'none' })?.kimono).toBe('none');
  });
});

describe('completeCharacter: pet name (AC9)', () => {
  it('keeps the pet name without the spaces around it when a pet is chosen', () => {
    expect(completeCharacter({ ...COMPLETE, pet: 'dog', petName: `  ${PET_NAME} ` })).toMatchObject({ pet: 'dog', petName: PET_NAME });
  });

  it('drops a typed pet name when "no pet" is chosen', () => {
    const character = completeCharacter({ ...NO_PET, petName: PET_NAME });

    expect(character).toStrictEqual({ ...NO_PET });
    expect(character !== undefined && 'petName' in character, 'the character has no pet name').toBe(false);
  });

  it('refuses a chosen pet with no name, an empty name or a name of only spaces, while a named pet is accepted', () => {
    expectAccepted({ ...COMPLETE, pet: 'rabbit', petName: PET_NAME }, 'a rabbit with a name');

    expectRefused(without({ ...COMPLETE, pet: 'rabbit' }, 'petName'), 'a rabbit with no name');
    expectRefused({ ...COMPLETE, pet: 'rabbit', petName: '' }, 'a rabbit with an empty name');
    expectRefused({ ...COMPLETE, pet: 'rabbit', petName: '   ' }, 'a rabbit with a name of only spaces');
  });
});
