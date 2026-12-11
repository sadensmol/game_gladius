import type { Box, Size } from './room-geometry';
import type { ButtonPlace } from './training';

export type ClubPart = 'wallpaper' | 'floor' | 'emblem' | 'trainer' | 'door';

type Picture = { readonly key: string; readonly url: string };

const NO_SIZE: Size = { width: 0, height: 0 };
const NO_BOX: Box = { x: 0, y: 0, ...NO_SIZE };

// in the 800x600 room
export const CLUB_SIZES: Readonly<Record<ClubPart, Size>> = {
  wallpaper: NO_SIZE,
  floor: NO_SIZE,
  emblem: NO_SIZE,
  trainer: NO_SIZE,
  door: NO_SIZE,
};

// back to front
export function clubPictures(): readonly { readonly part: ClubPart; readonly asset: Picture }[] {
  return [];
}

export function clubLayout(_width: number, _height: number): Readonly<Record<ClubPart, Box>> {
  return { wallpaper: NO_BOX, floor: NO_BOX, emblem: NO_BOX, trainer: NO_BOX, door: NO_BOX };
}

export function pushUpButtonPlace(_width: number, _height: number): ButtonPlace {
  return { x: 0, y: 0, radius: 0 };
}
