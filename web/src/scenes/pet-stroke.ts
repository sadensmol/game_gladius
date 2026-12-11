// lengths are in units of the 800x600 room
export type PetStroke = {
  // how far right of its place the hand is, in units of its drawing
  readonly handShift: number;
  readonly petHeightShare: number;
  readonly heartRise: number;
  readonly heartAlpha: number;
};

export const STROKE_MS = 1200;

const HAND_STROKES = 2;
const HAND_REACH = 30;
const PET_SNUGGLE = 0.08;
const HEART_RISE = 110;

export function petStroke(strokedMs: number): PetStroke {
  const share = strokedMs / STROKE_MS;
  return {
    handShift: HAND_REACH * Math.sin(2 * Math.PI * HAND_STROKES * share),
    petHeightShare: 1 - PET_SNUGGLE * Math.sin(Math.PI * HAND_STROKES * share) ** 2,
    heartRise: HEART_RISE * share,
    heartAlpha: 1 - share ** 2,
  };
}
