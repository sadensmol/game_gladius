import { describe, expect, it } from 'vitest';
import { clothingEligibility, outfitOf } from './clothing';

describe('clothing eligibility', () => {
  it('allows kimono outdoor training and fighting without granting school entry', () => {
    expect(clothingEligibility('kimono')).toEqual({ outdoor: true, school: false, training: true, fighting: true });
    expect(clothingEligibility('home')).toEqual({ outdoor: false, school: false, training: false, fighting: false });
  });

  it('allows uniform school travel but refuses training and fighting', () => {
    expect(clothingEligibility('schoolUniform')).toEqual({ outdoor: true, school: true, training: false, fighting: false });
  });

  it('derives legacy worn clothing rather than selected appearance', () => {
    expect(outfitOf({ kimonoOn: true })).toBe('kimono');
    expect(outfitOf({ kimonoOn: false })).toBe('home');
  });

  it('distinguishes a confirmed uniform from beltless home clothes', () => {
    expect(outfitOf({ outfit: 'schoolUniform', kimonoOn: false })).toBe('schoolUniform');
    expect(outfitOf({ outfit: 'home', kimonoOn: false })).toBe('home');
  });
});
