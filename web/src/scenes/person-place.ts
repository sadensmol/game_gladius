import { PERSON_SIZE, type WalkLimits } from '../person-motion';
import { CLUB_WORLD_WIDTH } from './club';
import { BED_BOX, type Box, DOOR_BOX, ROOM_HEIGHT, roomScale, type Size } from './room-geometry';
import type { WorldView } from './street-world';

// a person stands on this line of the room height, nearer than the furniture
const PERSON_FLOOR_LINE = 580;
// the drawing of a person takes the middle 60 % of its square picture
export const PERSON_DRAWN_SHARE = 0.6;
// from the middle of a person to the middle of a hand, in the 800x600 room
export const HAND_REACH = DOOR_BOX.width / 2;

export function personBox(width: number, height: number, heightShare: number): Box {
  const scale = roomScale(width, height);
  const size = PERSON_SIZE * heightShare * scale;
  const drawnWidth = PERSON_DRAWN_SHARE * size;
  return {
    // right of the bed, or at the right edge of the window when there is no space
    x: Math.min(scale * (BED_BOX.x + BED_BOX.width), width - drawnWidth) - (size - drawnWidth) / 2,
    y: (height * PERSON_FLOOR_LINE) / ROOM_HEIGHT - size,
    width: size,
    height: size,
  };
}

// the left edge and the width of the drawing at the first place of the person
export function drawnPerson(width: number, height: number, heightShare: number): Pick<Box, 'x' | 'width'> {
  const box = personBox(width, height, heightShare);
  return { x: box.x + ((1 - PERSON_DRAWN_SHARE) / 2) * box.width, width: PERSON_DRAWN_SHARE * box.width };
}

// the drawing of a person never leaves the window
export function walkLimits(width: number, height: number, heightShare: number): WalkLimits {
  const scale = roomScale(width, height);
  const drawn = drawnPerson(width, height, heightShare);
  return { min: -drawn.x / scale, max: (width - drawn.x - drawn.width) / scale };
}

export type StandingPerson = Size & {
  readonly heightShare: number;
  readonly offset: number;
  readonly worldView?: WorldView;
  readonly clubView?: { readonly viewOffset: number };
};

export function worldViewOf({ worldView, clubView }: StandingPerson): WorldView | undefined {
  return worldView ?? (clubView === undefined ? undefined : { width: CLUB_WORLD_WIDTH, offset: clubView.viewOffset });
}

export function personMiddle(person: StandingPerson): number {
  const { width, height, heightShare, offset } = person;
  const view = worldViewOf(person);
  if (view !== undefined) return offset * roomScale(width, height) - view.offset;
  const drawn = drawnPerson(width, height, heightShare);
  return drawn.x + drawn.width / 2 + roomScale(width, height) * offset;
}

// the share of the way between the walls, 0 at the left one and 1 at the right one
export function walkedShare(person: StandingPerson): number {
  const { width, height, heightShare, offset } = person;
  const view = worldViewOf(person);
  if (view !== undefined) return Math.min(Math.max(offset / view.width, 0), 1);
  const { min, max } = walkLimits(width, height, heightShare);
  return Math.min(Math.max((offset - min) / (max - min), 0), 1);
}
