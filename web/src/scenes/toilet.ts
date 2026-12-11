import { BATH, DOOR, TOILET_FLOOR, TOILET_FURNITURE, TOILET_WALLPAPER, WARDROBE } from '../assets';
import { type Box, DOOR_BOX, doorBox, FLOOR_BOX, FURNITURE_FLOOR_LINE, leftDoorBox, partBox, ROOM_HEIGHT, roomScale, type Size, WALLPAPER_BOX, wallAndFloorTiles } from './room-geometry';

export type ToiletLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly furniture: Box;
  readonly wardrobe: Box;
  readonly bath: Box;
  readonly leftDoor: Box;
};

export type ToiletPart = Exclude<keyof ToiletLayout, 'room'>;

// a thing with a hand in the picture of the furniture
export type ToiletThing = 'toilet' | 'washbasin' | 'washCabinet';

type Picture = { readonly key: string; readonly url: string };

// in the 800x600 room
export const TOILET_SIZES: Readonly<Record<ToiletPart, Size>> = {
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  furniture: { width: 460, height: 310 },
  wardrobe: { width: 150, height: 400 },
  bath: { width: 200, height: 130 },
  leftDoor: DOOR_BOX,
};

const FURNITURE_THINGS: Readonly<Record<ToiletThing, Box>> = {
  toilet: { x: 3, y: 138, width: 100, height: 140 },
  washbasin: { x: 96, y: 146, width: 180, height: 64 },
  washCabinet: { x: 104, y: 206, width: 164, height: 92 },
};
// from the left edge of the furniture to the free place in its picture
const BATH_LEFT = 268;

// back to front
export function toiletPictures(): readonly { readonly part: ToiletPart; readonly asset: Picture }[] {
  return [
    { part: 'wallpaper', asset: TOILET_WALLPAPER },
    { part: 'floor', asset: TOILET_FLOOR },
    { part: 'furniture', asset: TOILET_FURNITURE },
    { part: 'wardrobe', asset: WARDROBE },
    { part: 'bath', asset: BATH },
    { part: 'leftDoor', asset: DOOR },
  ];
}

export function toiletLayout(width: number, height: number): ToiletLayout {
  const scale = roomScale(width, height);
  const furniture: Size = { width: scale * TOILET_SIZES.furniture.width, height: scale * TOILET_SIZES.furniture.height };
  const wardrobe: Size = { width: scale * TOILET_SIZES.wardrobe.width, height: scale * TOILET_SIZES.wardrobe.height };
  const bath: Size = { width: scale * TOILET_SIZES.bath.width, height: scale * TOILET_SIZES.bath.height };
  const left = (width - furniture.width) / 2;
  const floorLine = (height * FURNITURE_FLOOR_LINE) / ROOM_HEIGHT;
  return {
    room: { x: 0, y: 0, width, height },
    ...wallAndFloorTiles(width, height),
    furniture: { x: left, y: (height * FLOOR_BOX.y) / ROOM_HEIGHT + scale * (FURNITURE_FLOOR_LINE - FLOOR_BOX.y) - furniture.height, ...furniture },
    // at the right end, where the other rooms have a door
    wardrobe: { x: doorBox(width, height).x, y: floorLine - wardrobe.height, ...wardrobe },
    bath: { x: left + scale * BATH_LEFT, y: (height * FLOOR_BOX.y) / ROOM_HEIGHT + scale * (FURNITURE_FLOOR_LINE - FLOOR_BOX.y) - bath.height, ...bath },
    leftDoor: leftDoorBox(width, height),
  };
}

export function toiletThingBox(thing: ToiletThing, width: number, height: number): Box {
  return partBox(toiletLayout(width, height).furniture, FURNITURE_THINGS[thing], roomScale(width, height));
}
