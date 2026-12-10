import { describe, expect, it } from 'vitest';

import type { Gender } from './character';
import { characterAbilities } from './character-abilities';

const YOUNGEST_AGE = 3;
const FIRST_ADULT_AGE = 18;
const LAST_FULL_AGE = 40;
const OLDEST_AGE = 50;
const EVERY_AGE = Array.from({ length: OLDEST_AGE - YOUNGEST_AGE + 1 }, (_, i) => YOUNGEST_AGE + i);
const GENDERS: readonly Gender[] = ['girl', 'boy'];

// a man of 30 is 1
const SHARES = [
  { age: 3, boySpeed: 0.5, girlSpeed: 0.575, boyJump: 0.5, girlJump: 0.4 },
  { age: 10, boySpeed: 0.733, girlSpeed: 0.843, boyJump: 0.733, girlJump: 0.587 },
  { age: 18, boySpeed: 1, girlSpeed: 1.15, boyJump: 1, girlJump: 0.8 },
  { age: 40, boySpeed: 1, girlSpeed: 1.15, boyJump: 1, girlJump: 0.8 },
  { age: 45, boySpeed: 0.625, girlSpeed: 0.719, boyJump: 0.625, girlJump: 0.5 },
  { age: 50, boySpeed: 0.25, girlSpeed: 0.2875, boyJump: 0.25, girlJump: 0.2 },
] as const;

function expectAgeRule(share: (age: number) => number, label: string): void {
  expect(share(YOUNGEST_AGE), `${label} at 3`).toBeGreaterThan(0);
  for (const age of EVERY_AGE.slice(1)) {
    const before = share(age - 1);
    const now = share(age);
    if (age <= FIRST_ADULT_AGE) {
      expect(now, `${label} grows up to ${age}`).toBeGreaterThan(before);
    } else if (age <= LAST_FULL_AGE) {
      expect(now, `${label} stays at ${age}`).toBeCloseTo(before, 9);
    } else {
      expect(now, `${label} falls at ${age}`).toBeLessThan(before);
    }
  }
  expect(share(OLDEST_AGE), `${label} at 50`).toBeGreaterThan(0);
  expect(share(OLDEST_AGE), `${label} at 50 against 3`).toBeLessThan(share(YOUNGEST_AGE));
}

describe('characterAbilities', () => {
  it('gives the speed of the age and the gender (AC4)', () => {
    for (const { age, boySpeed, girlSpeed } of SHARES) {
      expect(characterAbilities('boy', age).speedShare, `boy of ${age}`).toBeCloseTo(boySpeed, 2);
      expect(characterAbilities('girl', age).speedShare, `girl of ${age}`).toBeCloseTo(girlSpeed, 2);
    }
  });

  it('lets the speed grow from 3 to 18, stay up to 40 and fall under a child of 3 at 50 (AC4)', () => {
    for (const gender of GENDERS) {
      expectAgeRule((age) => characterAbilities(gender, age).speedShare, `speed of a ${gender}`);
    }
  });

  it('makes a girl faster than a boy at every age (AC5)', () => {
    for (const age of EVERY_AGE) {
      expect(characterAbilities('girl', age).speedShare, `at ${age}`).toBeGreaterThan(characterAbilities('boy', age).speedShare);
    }
  });

  it('gives the jump of the age and the gender (AC6)', () => {
    for (const { age, boyJump, girlJump } of SHARES) {
      expect(characterAbilities('boy', age).jumpShare, `boy of ${age}`).toBeCloseTo(boyJump, 2);
      expect(characterAbilities('girl', age).jumpShare, `girl of ${age}`).toBeCloseTo(girlJump, 2);
    }
  });

  it('lets the jump follow the age and makes a boy jump higher than a girl at every age (AC6)', () => {
    for (const gender of GENDERS) {
      expectAgeRule((age) => characterAbilities(gender, age).jumpShare, `jump of a ${gender}`);
    }
    for (const age of EVERY_AGE) {
      expect(characterAbilities('boy', age).jumpShare, `at ${age}`).toBeGreaterThan(characterAbilities('girl', age).jumpShare);
    }
  });
});
