import { DOOR, TOILET_FLOOR, TOILET_FURNITURE, TOILET_WALLPAPER } from '../assets';
import { type Box, DOOR_BOX, FLOOR_BOX, FURNITURE_FLOOR_LINE, leftDoorBox, ROOM_HEIGHT, roomScale, type Size, WALLPAPER_BOX, wallpaperAndFloor } from './room-geometry';

export type ToiletLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly furniture: Box;
  readonly wardrobe: Box;
  readonly leftDoor: Box;
};

export type ToiletPart = Exclude<keyof ToiletLayout, 'room'>;

type Picture = { readonly key: string; readonly url: string };

// in the 800x600 room
export const TOILET_SIZES: Readonly<Record<ToiletPart, Size>> = {
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  furniture: { width: 460, height: 310 },
  wardrobe: { width: 0, height: 0 },
  leftDoor: DOOR_BOX,
};

// back to front
export function toiletPictures(): readonly { readonly part: ToiletPart; readonly asset: Picture }[] {
  return [
    { part: 'wallpaper', asset: TOILET_WALLPAPER },
    { part: 'floor', asset: TOILET_FLOOR },
    { part: 'furniture', asset: TOILET_FURNITURE },
    { part: 'leftDoor', asset: DOOR },
  ];
}

export function toiletLayout(width: number, height: number): ToiletLayout {
  const scale = roomScale(width, height);
  const furniture: Size = { width: scale * TOILET_SIZES.furniture.width, height: scale * TOILET_SIZES.furniture.height };
  return {
    room: { x: 0, y: 0, width, height },
    ...wallpaperAndFloor(width, height),
    furniture: { x: (width - furniture.width) / 2, y: (height * FURNITURE_FLOOR_LINE) / ROOM_HEIGHT - furniture.height, ...furniture },
    wardrobe: { x: 0, y: 0, ...TOILET_SIZES.wardrobe },
    leftDoor: leftDoorBox(width, height),
  };
}
