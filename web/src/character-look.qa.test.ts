import { describe, expect, it } from 'vitest';

import { characterLook } from './character-look';

// the hair colors of girl.svg and boy.svg, and the grey of a 50-year-old
const GIRL_HAIR = 0x7a4a26;
const BOY_HAIR = 0x3b2a1e;
const GREY_HAIR = 0xb8b8b8;
// halfway from 0x7A4A26 (122, 74, 38) to 0xB8B8B8 (184, 184, 184): (153, 129, 111)
const GIRL_HAIR_AT_40 = 0x99816f;
const YOUNGEST = 3;
const CHILD = 10;
const LAST_CHILD_AGE = 17;
const ADULT_AGE = 18;
const GREYING_START = 30;
const MIDDLE_AGE = 40;
const OLDEST = 50;
const YOUNGEST_HEIGHT = 0.6;
// 0.6 + 0.4 × (10 − 3) / 15
const HEIGHT_AT_10 = 0.7866667;

describe('characterLook', () => {
  describe('outfit and belt', () => {
    it('dresses the person in a kimono of the chosen color', () => {
      expect(characterLook('boy', { kimono: 'blue' }).outfit).toBe('blue');
    });

    it('gives today\'s look when only the gender is known: white kimono, no belt, own hair, braids, full height', () => {
      expect(characterLook('girl', { gender: 'girl' })).toStrictEqual({
        outfit: 'white',
        belt: 'none',
        hairColor: GIRL_HAIR,
        beard: false,
        braids: true,
        heightShare: 1,
      });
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

  describe('beard', () => {
    it('gives a grown man a beard', () => {
      expect(characterLook('boy', { age: GREYING_START }).beard).toBe(true);
    });

    it('gives the boy a beard from age 18 and none at 17', () => {
      expect(characterLook('boy', { age: ADULT_AGE }).beard, 'age 18').toBe(true);
      expect(characterLook('boy', { age: LAST_CHILD_AGE }).beard, 'age 17').toBe(false);
    });
  });

  describe('braids', () => {
    it('gives a young girl her braids', () => {
      expect(characterLook('girl', { age: CHILD }).braids).toBe(true);
    });

    it('keeps the braids at 17 and takes them off from 18', () => {
      expect(characterLook('girl', { age: LAST_CHILD_AGE }).braids, 'age 17').toBe(true);
      expect(characterLook('girl', { age: ADULT_AGE }).braids, 'age 18').toBe(false);
    });
  });

  describe('hair color', () => {
    it('turns the hair halfway grey at 40', () => {
      expect(characterLook('girl', { age: MIDDLE_AGE }).hairColor).toBe(GIRL_HAIR_AT_40);
    });

    it('keeps the own hair color up to age 30', () => {
      expect(characterLook('boy', { age: GREYING_START }).hairColor, 'boy at 30').toBe(BOY_HAIR);
      expect(characterLook('girl', { age: YOUNGEST }).hairColor, 'girl at 3').toBe(GIRL_HAIR);
    });

    it('makes the hair fully grey at 50', () => {
      expect(characterLook('boy', { age: OLDEST }).hairColor, 'boy').toBe(GREY_HAIR);
      expect(characterLook('girl', { age: OLDEST }).hairColor, 'girl').toBe(GREY_HAIR);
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
