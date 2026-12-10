import { describe, expect, it } from 'vitest';

import { type CharacterDraft, completeCharacter, withDefaultAnswers } from './character';

const NAME = 'Аня';
const PET_NAME = 'Мурка';

describe('withDefaultAnswers', () => {
  it('chooses a white belt, a black kimono, floor 1 and age 8 for a new player, and nothing else (AC3)', () => {
    expect(withDefaultAnswers({})).toEqual({ belt: 'white', kimono: 'black', floor: 1, age: 8 });
  });

  it('keeps every saved answer, also "no belt" and "no kimono" (AC4)', () => {
    const saved: CharacterDraft = {
      gender: 'boy',
      name: NAME,
      age: 50,
      belt: 'none',
      floor: 5,
      pet: 'cat',
      petName: PET_NAME,
      kimono: 'none',
    };

    expect(withDefaultAnswers(saved)).toEqual(saved);
  });

  it('fills only the missing answers of a half-answered record, each row on its own (AC4)', () => {
    expect(withDefaultAnswers({ gender: 'girl', name: NAME, belt: 'grey-white', age: 3 }), 'belt and age answered').toEqual({
      gender: 'girl',
      name: NAME,
      belt: 'grey-white',
      age: 3,
      kimono: 'black',
      floor: 1,
    });
    expect(withDefaultAnswers({ kimono: 'none', floor: 4, pet: 'none' }), 'kimono, floor and pet answered').toEqual({
      kimono: 'none',
      floor: 4,
      pet: 'none',
      belt: 'white',
      age: 8,
    });
  });

  it('fills an answer that was dropped as damaged, so it reads as undefined (AC4)', () => {
    const dropped: CharacterDraft = { gender: 'girl', name: undefined, age: undefined, belt: undefined, floor: undefined, kimono: undefined };

    expect(withDefaultAnswers(dropped)).toEqual({ gender: 'girl', belt: 'white', kimono: 'black', floor: 1, age: 8 });
  });

  it('makes a whole character from a gender, a name and a pet with its name (AC5)', () => {
    expect(completeCharacter(withDefaultAnswers({ gender: 'girl', name: NAME, pet: 'cat', petName: PET_NAME }))).toStrictEqual({
      gender: 'girl',
      name: NAME,
      age: 8,
      belt: 'white',
      floor: 1,
      kimono: 'black',
      pet: 'cat',
      petName: PET_NAME,
    });
  });
});
