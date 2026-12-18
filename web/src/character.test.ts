import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  withDefaultAnswers,
} from './character';
import { characterAbilities } from './character-abilities';
import { type AgeDetail, characterLook } from './character-look';
import { loadCharacterDraft, saveCharacterDraft } from './character-memory';

const STORAGE_KEY = 'gladius.character';
const COMPLETE: CharacterDraft = {
  gender: 'girl',
  name: 'Аня',
  age: 7,
  belt: 'white',
  floor: 3,
  pet: 'cat',
  kimono: 'blue',
  petName: 'Мурка',
};
const NO_PET: CharacterDraft = { gender: 'boy', name: 'Аня', age: 7, belt: 'none', floor: 3, pet: 'none', kimono: 'none' };
const GIRL_HAIR = 0x7a4a26;
const BOY_HAIR = 0x3b2a1e;
const GREY_HAIR = 0xb8b8b8;
const EVERY_AGE = Array.from({ length: AGE_MAX - AGE_MIN + 1 }, (_, i) => AGE_MIN + i);

function without(draft: CharacterDraft, field: keyof CharacterDraft): CharacterDraft {
  const { [field]: _dropped, ...rest } = draft;
  return rest;
}

function expectRgb(color: number, expected: readonly [number, number, number]): void {
  const channels = [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];
  for (const [i, channel] of channels.entries()) {
    expect(Math.abs(channel - (expected[i] ?? Number.NaN))).toBeLessThanOrEqual(1);
  }
}

describe('completeCharacter and defaults', () => {
  it('turns a complete draft into a character and exposes exact option tables', () => {
    expect(GENDERS).toEqual(['girl', 'boy']);
    expect(BELTS).toEqual(expect.arrayContaining(['white', 'grey-white', 'none']));
    expect(FLOORS).toEqual([1, 2, 3, 4, 5]);
    expect(PETS).toEqual(expect.arrayContaining(['cat', 'dog', 'rabbit', 'none']));
    expect(KIMONO_COLORS.map((c) => c.key)).toEqual(['white', 'blue', 'light-blue', 'black', 'grey', 'yellow', 'orange', 'red', 'green', 'pink']);
    expect(new Set(KIMONO_COLORS.map((c) => c.hex)).size).toBe(KIMONO_COLORS.length);
    expect(KIMONO_COLORS.find((c) => c.key === 'white')?.hex).toBe(0xffffff);
    expect(AGE_MIN).toBe(3);
    expect(AGE_MAX).toBe(50);
    expect(NAME_MAX_LENGTH).toBe(20);
    expect(completeCharacter(COMPLETE)).toStrictEqual(COMPLETE);
  });

  it.each(['gender', 'name', 'age', 'belt', 'floor', 'pet', 'kimono'] as const)('refuses draft missing %s', (field) => {
    expect(completeCharacter(without(COMPLETE, field))).toBeUndefined();
  });

  it.each([
    { label: 'trimmed name', draft: { ...COMPLETE, name: '  Аня  ' }, expected: 'Аня' },
    { label: 'max 20 chars', draft: { ...COMPLETE, name: ' Александра Ивановна1 ' }, expected: 'Александра Ивановна1' },
  ])('accepts $label', ({ draft, expected }) => {
    expect(completeCharacter(draft)?.name).toBe(expected);
  });

  it.each(['', '   ', '\t \n', 'Александра Ивановна12'])('refuses invalid name %j', (name) => {
    expect(completeCharacter({ ...COMPLETE, name })).toBeUndefined();
  });

  it.each([2, 51, 0, -1, 7.5, Number.NaN, Number.POSITIVE_INFINITY])('refuses invalid age %s', (age) => {
    expect(completeCharacter({ ...COMPLETE, age })).toBeUndefined();
  });

  it.each([0, 6, 2.5, -1])('refuses invalid floor %s', (floor) => {
    expect(completeCharacter({ ...COMPLETE, floor: floor as Floor })).toBeUndefined();
  });

  it('handles pet names and drops petName when no pet is chosen', () => {
    expect(completeCharacter({ ...COMPLETE, pet: 'dog', petName: '  Мурка ' })).toMatchObject({ pet: 'dog', petName: 'Мурка' });
    const withoutPet = completeCharacter({ ...NO_PET, petName: 'Мурка' });
    expect(withoutPet).toStrictEqual(NO_PET);
    expect(withoutPet !== undefined && 'petName' in withoutPet).toBe(false);
    for (const bad of [undefined, '', '   ']) {
      expect(completeCharacter({ ...COMPLETE, pet: 'rabbit', petName: bad })).toBeUndefined();
    }
  });

  it.each([
    { label: 'empty draft', input: {}, expected: { belt: 'white', kimono: 'black', floor: 1, age: 8 } },
    {
      label: 'already complete draft',
      input: { gender: 'boy', name: 'Аня', age: 50, belt: 'none', floor: 5, pet: 'cat', petName: 'Мурка', kimono: 'none' } as CharacterDraft,
      expected: { gender: 'boy', name: 'Аня', age: 50, belt: 'none', floor: 5, pet: 'cat', petName: 'Мурка', kimono: 'none' },
    },
    {
      label: 'explicit undefined fields',
      input: { gender: 'girl', name: undefined, age: undefined, belt: undefined, floor: undefined, kimono: undefined } as CharacterDraft,
      expected: { gender: 'girl', belt: 'white', kimono: 'black', floor: 1, age: 8 },
    },
  ])('applies default answers without overriding saved choices ($label)', ({ input, expected }) => {
    expect(withDefaultAnswers(input)).toEqual(expected);
  });
});

describe('characterAbilities', () => {
  it.each([
    { age: 3, boySpeed: 0.5, girlSpeed: 0.575, boyJump: 0.5, girlJump: 0.4 },
    { age: 10, boySpeed: 0.733, girlSpeed: 0.843, boyJump: 0.733, girlJump: 0.587 },
    { age: 18, boySpeed: 1, girlSpeed: 1.15, boyJump: 1, girlJump: 0.8 },
    { age: 40, boySpeed: 1, girlSpeed: 1.15, boyJump: 1, girlJump: 0.8 },
    { age: 45, boySpeed: 0.625, girlSpeed: 0.719, boyJump: 0.625, girlJump: 0.5 },
    { age: 50, boySpeed: 0.25, girlSpeed: 0.2875, boyJump: 0.25, girlJump: 0.2 },
  ])('scales speed and jump at age $age', ({ age, boySpeed, girlSpeed, boyJump, girlJump }) => {
    expect(characterAbilities('boy', age).speedShare).toBeCloseTo(boySpeed, 2);
    expect(characterAbilities('girl', age).speedShare).toBeCloseTo(girlSpeed, 2);
    expect(characterAbilities('boy', age).jumpShare).toBeCloseTo(boyJump, 2);
    expect(characterAbilities('girl', age).jumpShare).toBeCloseTo(girlJump, 2);
  });

  it('keeps girls faster and boys jumping higher across all ages 3..50 with monotonic age curve', () => {
    for (const age of EVERY_AGE) {
      expect(characterAbilities('girl', age).speedShare).toBeGreaterThan(characterAbilities('boy', age).speedShare);
      expect(characterAbilities('boy', age).jumpShare).toBeGreaterThan(characterAbilities('girl', age).jumpShare);
    }
    for (const gender of GENDERS) {
      for (const age of EVERY_AGE.slice(1)) {
        const prev = characterAbilities(gender, age - 1).speedShare;
        const curr = characterAbilities(gender, age).speedShare;
        if (age <= 18) expect(curr).toBeGreaterThan(prev);
        else if (age <= 40) expect(curr).toBeCloseTo(prev, 9);
        else expect(curr).toBeLessThan(prev);
      }
      expect(characterAbilities(gender, 50).speedShare).toBeLessThan(characterAbilities(gender, 3).speedShare);
    }
  });
});

describe('characterLook', () => {
  it('computes plain look, kimono color, belt, and no-kimono belt preservation', () => {
    expect(characterLook('girl', { gender: 'girl' })).toMatchObject({ outfit: 'white', belt: 'none', heightShare: 1, hairColor: GIRL_HAIR, details: ['braids'] });
    expect(characterLook('boy', { gender: 'boy' })).toMatchObject({ outfit: 'white', belt: 'none', heightShare: 1, hairColor: BOY_HAIR, details: [] });
    expect(characterLook('boy', { kimono: 'none', belt: 'white' })).toMatchObject({ outfit: 'none', belt: 'white' });
    expect(characterLook('girl', { kimono: 'blue', belt: 'grey-white' })).toMatchObject({ outfit: 'blue', belt: 'grey-white' });
  });

  it.each<{ gender: 'boy' | 'girl'; first: number; last: number; details: readonly AgeDetail[] }>([
    { gender: 'boy', first: 3, last: 5, details: ['cheeks', 'smile'] },
    { gender: 'boy', first: 6, last: 12, details: ['smile'] },
    { gender: 'boy', first: 13, last: 17, details: ['headband'] },
    { gender: 'boy', first: 18, last: 29, details: ['stubble'] },
    { gender: 'boy', first: 30, last: 44, details: ['beard'] },
    { gender: 'boy', first: 45, last: 50, details: ['beard', 'laugh-lines'] },
    { gender: 'girl', first: 3, last: 5, details: ['braids', 'cheeks', 'smile'] },
    { gender: 'girl', first: 6, last: 12, details: ['braids', 'smile'] },
    { gender: 'girl', first: 13, last: 17, details: ['braids', 'headband'] },
    { gender: 'girl', first: 18, last: 29, details: ['ponytail'] },
    { gender: 'girl', first: 30, last: 44, details: ['bun'] },
    { gender: 'girl', first: 45, last: 50, details: ['bun', 'laugh-lines'] },
  ])('assigns exact age details for $gender ages $first-$last', ({ gender, first, last, details }) => {
    const expected = [...details].sort();
    for (const age of [first, Math.floor((first + last) / 2), last]) {
      expect([...characterLook(gender, { age }).details].sort()).toEqual(expected);
    }
  });

  it('greys hair after 40 and beard after 45 and scales height linearly from 3 to 18', () => {
    expect(characterLook('boy', { age: 40 })).toMatchObject({ hairColor: BOY_HAIR, beardColor: BOY_HAIR });
    expect(characterLook('girl', { age: 40 }).hairColor).toBe(GIRL_HAIR);
    expectRgb(characterLook('girl', { age: 41 }).hairColor, [128.2, 85, 52.6]);
    expectRgb(characterLook('boy', { age: 41 }).hairColor, [71.5, 56.2, 45.4]);
    expectRgb(characterLook('girl', { age: 45 }).hairColor, [153, 129, 111]);
    expect(characterLook('boy', { age: 45 }).beardColor).toBe(BOY_HAIR);
    expectRgb(characterLook('boy', { age: 46 }).beardColor, [71.5, 56.2, 45.4]);
    expect(characterLook('boy', { age: 50 }).hairColor).toBe(GREY_HAIR);
    expect(characterLook('girl', { age: 50 }).hairColor).toBe(GREY_HAIR);
    expectRgb(characterLook('boy', { age: 50 }).beardColor, [121.5, 113, 107]);
    expect(characterLook('girl', { age: 3 }).heightShare).toBeCloseTo(0.6, 6);
    expect(characterLook('boy', { age: 10 }).heightShare).toBeCloseTo(0.7866667, 6);
    expect(characterLook('girl', { age: 18 }).heightShare).toBeCloseTo(1, 6);
    expect(characterLook('boy', { age: 50 }).heightShare).toBeCloseTo(1, 6);
  });
});

describe('character memory', () => {
  beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('ignores non-object, corrupt JSON, and throwing storage while preserving valid saved draft fields', () => {
    vi.stubGlobal('localStorage', { getItem: (key: string) => (key === STORAGE_KEY ? '5' : null) });
    expect(loadCharacterDraft()).toStrictEqual({});

    vi.stubGlobal('localStorage', { getItem: (key: string) => (key === STORAGE_KEY ? '{bad json' : null) });
    expect(loadCharacterDraft()).toStrictEqual({});

    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); } });
    expect(loadCharacterDraft()).toStrictEqual({});

    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (key === STORAGE_KEY ? JSON.stringify({ gender: 'girl', name: 'Nika', age: 9, belt: 'white', floor: 2, pet: 'cat', petName: 'Milo', kimono: 'blue', homeStop: 'isani' }) : null),
    });
    expect(loadCharacterDraft()).toEqual({ gender: 'girl', name: 'Nika', age: 9, belt: 'white', floor: 2, pet: 'cat', petName: 'Milo', kimono: 'blue', homeStop: 'isani' });

    vi.stubGlobal('localStorage', undefined);
    expect(loadCharacterDraft()).toStrictEqual({});
    expect(() => saveCharacterDraft({ gender: 'girl' })).not.toThrow();

    vi.stubGlobal('localStorage', { setItem: () => { throw new Error('quota exceeded'); } });
    expect(() => saveCharacterDraft({ gender: 'boy' })).not.toThrow();
  });
});
