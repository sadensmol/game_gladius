import { DOOR, TOILET_FLOOR, TOILET_FURNITURE, TOILET_WALLPAPER, WARDROBE } from '../assets';
import { type Box, DOOR_BOX, doorBox, FLOOR_BOX, FURNITURE_FLOOR_LINE, leftDoorBox, ROOM_HEIGHT, roomScale, type Size, WALLPAPER_BOX, wallpaperAndFloor } from './room-geometry';

export type ToiletLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly furniture: Box;
  readonly wardrobe: Box;
  readonly leftDoor: Box;
};

export type ToiletPart = Exclude<keyof ToiletLayout, 'room'>;

// a thing of the toilet room with a hand, beside the furniture that opens
export type ToiletThing = 'toilet' | 'washbasin' | 'bath';

type Picture = { readonly key: string; readonly url: string };

// in the 800x600 room
export const TOILET_SIZES: Readonly<Record<ToiletPart, Size>> = {
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  furniture: { width: 460, height: 310 },
  wardrobe: { width: 150, height: 400 },
  leftDoor: DOOR_BOX,
};

// back to front
export function toiletPictures(): readonly { readonly part: ToiletPart; readonly asset: Picture }[] {
  return [
    { part: 'wallpaper', asset: TOILET_WALLPAPER },
    { part: 'floor', asset: TOILET_FLOOR },
    { part: 'furniture', asset: TOILET_FURNITURE },
    { part: 'wardrobe', asset: WARDROBE },
    { part: 'leftDoor', asset: DOOR },
  ];
}

export function toiletLayout(width: number, height: number): ToiletLayout {
  const scale = roomScale(width, height);
  const furniture: Size = { width: scale * TOILET_SIZES.furniture.width, height: scale * TOILET_SIZES.furniture.height };
  const wardrobe: Size = { width: scale * TOILET_SIZES.wardrobe.width, height: scale * TOILET_SIZES.wardrobe.height };
  const floorLine = (height * FURNITURE_FLOOR_LINE) / ROOM_HEIGHT;
  return {
    room: { x: 0, y: 0, width, height },
    ...wallpaperAndFloor(width, height),
    furniture: { x: (width - furniture.width) / 2, y: floorLine - furniture.height, ...furniture },
    // at the right end, where the other rooms have a door
    wardrobe: { x: doorBox(width, height).x, y: floorLine - wardrobe.height, ...wardrobe },
    leftDoor: leftDoorBox(width, height),
  };
}
