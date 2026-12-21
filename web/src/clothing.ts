export type Outfit = 'home' | 'kimono' | 'schoolUniform';

export type ClothingEligibility = Readonly<{
  outdoor: boolean;
  school: boolean;
  training: boolean;
  fighting: boolean;
}>;

export function outfitOf(state: Readonly<{ outfit?: Outfit; kimonoOn: boolean }>): Outfit {
  return state.outfit ?? (state.kimonoOn ? 'kimono' : 'home');
}

export function clothingEligibility(outfit: Outfit): ClothingEligibility {
  switch (outfit) {
    case 'home': return { outdoor: false, school: false, training: false, fighting: false };
    case 'kimono': return { outdoor: true, school: false, training: true, fighting: true };
    case 'schoolUniform': return { outdoor: true, school: true, training: false, fighting: false };
  }
}
