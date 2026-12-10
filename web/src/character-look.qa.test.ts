import { describe, expect, it } from 'vitest';

import { type AgeDetail, characterLook } from './character-look';

// the hair colors of girl.svg and boy.svg, and the grey of a 50-year-old
const GIRL_HAIR = 0x7a4a26;
const BOY_HAIR = 0x3b2a1e;
const GREY_HAIR = 0xb8b8b8;
// a tenth and a half of the way from 0x7A4A26 (122, 74, 38) to 0xB8B8B8 (184, 184, 184)
const GIRL_HAIR_AT_41: Rgb = [128.2, 85, 52.6];
const GIRL_HAIR_AT_45: Rgb = [153, 129, 111];
// a tenth and a half of the way from 0x3B2A1E (59, 42, 30) to 0xB8B8B8 (184, 184, 184)
const BOY_HAIR_AT_41: Rgb = [71.5, 56.2, 45.4];
const BEARD_AT_46: Rgb = [71.5, 56.2, 45.4];
const BEARD_AT_50: Rgb = [121.5, 113, 107];
const YOUNGEST = 3;
const CHILD = 10;
const LAST_ROSY_AGE = 5;
const LAST_SMILE_AGE = 12;
const TEENAGER = 13;
const ADULT_AGE = 18;
const LAST_OWN_HAIR_AGE = 40;
const LAST_OWN_BEARD_AGE = 45;
const OLDEST = 50;
const YOUNGEST_HEIGHT = 0.6;
// 0.6 + 0.4 × (10 − 3) / 15
const HEIGHT_AT_10 = 0.7866667;

type Rgb = readonly [number, number, number];
type AgeGroup = { readonly first: number; readonly last: number; readonly details: readonly AgeDetail[] };

const BOY_GROUPS: readonly AgeGroup[] = [
  { first: 3, last: 5, details: ['cheeks', 'smile'] },
  { first: 6, last: 12, details: ['smile'] },
  { first: 13, last: 17, details: ['headband'] },
  { first: 18, last: 29, details: ['stubble'] },
  { first: 30, last: 44, details: ['beard'] },
  { first: 45, last: 50, details: ['beard', 'laugh-lines'] },
];
const GIRL_GROUPS: readonly AgeGroup[] = [
  { first: 3, last: 5, details: ['braids', 'cheeks', 'smile'] },
  { first: 6, last: 12, details: ['braids', 'smile'] },
  { first: 13, last: 17, details: ['braids', 'headband'] },
  { first: 18, last: 29, details: ['ponytail'] },
  { first: 30, last: 44, details: ['bun'] },
  { first: 45, last: 50, details: ['bun', 'laugh-lines'] },
];

// the order of the details is free
function detailsAt(gender: 'girl' | 'boy', age: number): AgeDetail[] {
  return [...characterLook(gender, { age }).details].sort();
}

function expectColor(color: number, expected: Rgb, what: string): void {
  const channels = [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];
  for (const [i, channel] of channels.entries()) {
    expect(Math.abs(channel - (expected[i] ?? Number.NaN)), `${what}: channel ${i} of ${channels.join(', ')}, expected ${expected.join(', ')}`).toBeLessThanOrEqual(1);
  }
}

describe('characterLook', () => {
  describe('outfit and belt', () => {
    it('dresses the person in a kimono of the chosen color', () => {
      expect(characterLook('boy', { kimono: 'blue' }).outfit).toBe('blue');
    });

    it('gives the plain look when only the gender is known: white kimono, no belt, own hair, full height, and braids on the girl', () => {
      const plain = { outfit: 'white', belt: 'none', heightShare: 1 };

      expect(characterLook('girl', { gender: 'girl' }), 'girl').toMatchObject({ ...plain, hairColor: GIRL_HAIR, details: ['braids'] });
      expect(characterLook('boy', { gender: 'boy' }), 'boy').toMatchObject({ ...plain, hairColor: BOY_HAIR, details: [] });
    });

    it('puts the chosen belt on the waist', () => {
      expect(characterLook('girl', { belt: 'grey-white' }).belt).toBe('grey-white');
    });

    it('keeps the chosen belt on the rash guard of "no kimono"', () => {
      const look = characterLook('boy', { kimono: 'none', belt: 'white' });

      expect(look.outfit, 'outfit').toBe('none');
      expect(look.belt, 'belt').toBe('white');
    });
  });

  describe('age groups', () => {
    it('gives the boy other details in each of the six age groups (AC7)', () => {
      for (const { first, last, details } of BOY_GROUPS) {
        const middle = Math.floor((first + last) / 2);
        expect(detailsAt('boy', middle), `boy at ${middle}`).toEqual([...details].sort());
      }
    });

    it('gives the girl other details in each of the six age groups (AC7)', () => {
      for (const { first, last, details } of GIRL_GROUPS) {
        const middle = Math.floor((first + last) / 2);
        expect(detailsAt('girl', middle), `girl at ${middle}`).toEqual([...details].sort());
      }
    });

    it('changes the details exactly at the first and the last age of each group (AC7)', () => {
      for (const [gender, groups] of [
        ['boy', BOY_GROUPS],
        ['girl', GIRL_GROUPS],
      ] as const) {
        for (const { first, last, details } of groups) {
          expect(detailsAt(gender, first), `${gender} at ${first}`).toEqual([...details].sort());
          expect(detailsAt(gender, last), `${gender} at ${last}`).toEqual([...details].sort());
        }
      }
    });
  });

  describe('smile of a child', () => {
    it('shows with the rosy cheeks at 3, the youngest age, and at 5 (AC2)', () => {
      for (const age of [YOUNGEST, LAST_ROSY_AGE]) {
        expect(detailsAt('boy', age), `boy at ${age}`).toEqual(['cheeks', 'smile']);
        expect(detailsAt('girl', age), `girl at ${age}`).toEqual(['braids', 'cheeks', 'smile']);
      }
    });

    it('shows at 12 and is gone at 13 (AC3)', () => {
      for (const gender of ['girl', 'boy'] as const) {
        expect(detailsAt(gender, LAST_SMILE_AGE), `${gender} at 12`).toContain('smile');
        expect(detailsAt(gender, TEENAGER), `${gender} at 13`).not.toContain('smile');
      }
    });

    it('needs an age answer (AC3)', () => {
      for (const gender of ['girl', 'boy'] as const) {
        expect(detailsAt(gender, CHILD), `${gender} at 10`).toContain('smile');
        expect(characterLook(gender, { gender }).details, `${gender} with no age answer`).not.toContain('smile');
      }
    });
  });

  describe('hair and beard color', () => {
    it('keeps the own color of the hair and the beard at 40 (AC6)', () => {
      const man = characterLook('boy', { age: LAST_OWN_HAIR_AGE });

      expect(man.hairColor, 'hair of the man').toBe(BOY_HAIR);
      expect(man.beardColor, 'beard of the man').toBe(BOY_HAIR);
      expect(characterLook('girl', { age: LAST_OWN_HAIR_AGE }).hairColor, 'hair of the woman').toBe(GIRL_HAIR);
    });

    it('greys the hair step by step from 41, half grey at 45 (AC6)', () => {
      expectColor(characterLook('girl', { age: 41 }).hairColor, GIRL_HAIR_AT_41, 'woman at 41');
      expectColor(characterLook('boy', { age: 41 }).hairColor, BOY_HAIR_AT_41, 'man at 41');
      expectColor(characterLook('girl', { age: 45 }).hairColor, GIRL_HAIR_AT_45, 'woman at 45');
    });

    it('keeps the own color of the beard at 45 and starts to grey it at 46 (AC6)', () => {
      expect(characterLook('boy', { age: LAST_OWN_BEARD_AGE }).beardColor, 'beard at 45').toBe(BOY_HAIR);
      expectColor(characterLook('boy', { age: LAST_OWN_BEARD_AGE + 1 }).beardColor, BEARD_AT_46, 'beard at 46');
    });

    it('makes the hair fully grey and the beard only half grey at 50 (AC6)', () => {
      const man = characterLook('boy', { age: OLDEST });

      expect(man.hairColor, 'hair of the man').toBe(GREY_HAIR);
      expect(characterLook('girl', { age: OLDEST }).hairColor, 'hair of the woman').toBe(GREY_HAIR);
      expectColor(man.beardColor, BEARD_AT_50, 'beard');
    });

    it('keeps the own color of the stubble of a young man and of a child\'s hair', () => {
      expect(characterLook('boy', { age: ADULT_AGE }).beardColor, 'stubble at 18').toBe(BOY_HAIR);
      expect(characterLook('girl', { age: YOUNGEST }).hairColor, 'girl at 3').toBe(GIRL_HAIR);
    });
  });

  describe('height', () => {
    it('makes a 3-year-old 60 % tall and an 18-year-old full height', () => {
      expect(characterLook('girl', { age: YOUNGEST }).heightShare, 'age 3').toBeCloseTo(YOUNGEST_HEIGHT, 6);
      expect(characterLook('girl', { age: ADULT_AGE }).heightShare, 'age 18').toBeCloseTo(1, 6);
    });

    it('grows evenly between 3 and 18 and stays full height after 18', () => {
      expect(characterLook('boy', { age: CHILD }).heightShare, 'age 10').toBeCloseTo(HEIGHT_AT_10, 6);
      expect(characterLook('boy', { age: OLDEST }).heightShare, 'age 50').toBeCloseTo(1, 6);
    });
  });
});
