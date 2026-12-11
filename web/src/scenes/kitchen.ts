import { DOOR, KITCHEN_FLOOR, KITCHEN_FURNITURE, KITCHEN_WALLPAPER } from '../assets';
import {
  type Box,
  DOOR_BOX,
  doorBox,
  FLOOR_BOX,
  FURNITURE_FLOOR_LINE,
  leftDoorBox,
  ROOM_HEIGHT,
  roomScale,
  type Size,
  WALLPAPER_BOX,
  wallpaperAndFloor,
} from './room-geometry';

export type KitchenLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly furniture: Box;
  readonly leftDoor: Box;
  readonly door: Box;
};

export type KitchenPart = Exclude<keyof KitchenLayout, 'room'>;

// a thing of the kitchen with a hand, in the picture of the furniture or at the table
export type KitchenThing = 'stove' | 'sink' | 'chair1' | 'chair2' | 'chair3';

type Picture = { readonly key: string; readonly url: string };

// in the 800x600 room
export const KITCHEN_SIZES: Readonly<Record<KitchenPart, Size>> = {
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  furniture: { width: 460, height: 310 },
  leftDoor: DOOR_BOX,
  door: DOOR_BOX,
};

// back to front
export function kitchenPictures(): readonly { readonly part: KitchenPart; readonly asset: Picture }[] {
  return [
    { part: 'wallpaper', asset: KITCHEN_WALLPAPER },
    { part: 'floor', asset: KITCHEN_FLOOR },
    { part: 'furniture', asset: KITCHEN_FURNITURE },
    { part: 'leftDoor', asset: DOOR },
    { part: 'door', asset: DOOR },
  ];
}

export function kitchenLayout(width: number, height: number): KitchenLayout {
  const scale = roomScale(width, height);
  const furniture: Size = { width: scale * KITCHEN_SIZES.furniture.width, height: scale * KITCHEN_SIZES.furniture.height };
  return {
    room: { x: 0, y: 0, width, height },
    ...wallpaperAndFloor(width, height),
    furniture: { x: (width - furniture.width) / 2, y: (height * FURNITURE_FLOOR_LINE) / ROOM_HEIGHT - furniture.height, ...furniture },
    leftDoor: leftDoorBox(width, height),
    door: doorBox(width, height),
  };
}
