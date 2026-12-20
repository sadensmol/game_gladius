export type Outfit = 'home' | 'kimono' | 'schoolUniform';

export type ClothingEligibility = Readonly<{
  outdoor: boolean;
  school: boolean;
  training: boolean;
  fighting: boolean;
}>;

export function outfitOf(_state: Readonly<{ outfit?: Outfit; kimonoOn: boolean }>): Outfit {
  return 'home';
}

export function clothingEligibility(_outfit: Outfit): ClothingEligibility {
  return { outdoor: false, school: false, training: false, fighting: false };
}
