import { DOOR, KITCHEN_CHAIRS, KITCHEN_FLOOR, KITCHEN_FURNITURE, KITCHEN_TABLE, KITCHEN_WALLPAPER } from '../assets';
import {
  type Box,
  DOOR_BOX,
  doorBox,
  FLOOR_BOX,
  FURNITURE_FLOOR_LINE,
  leftDoorBox,
  partBox,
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
  readonly chairs: Box;
  readonly kitchenTable: Box;
};

export type KitchenPart = Exclude<keyof KitchenLayout, 'room'>;

export type ChairPart = 'chair1' | 'chair2' | 'chair3';

// in the picture of the furniture
type FurnitureThing = 'fridge' | 'stove' | 'sink' | 'wallCabinet' | 'baseCabinet';

// a thing of the kitchen with a hand
export type KitchenThing = FurnitureThing | ChairPart;

type Picture = { readonly key: string; readonly url: string };

// in the 800x600 room
export const KITCHEN_SIZES: Readonly<Record<KitchenPart, Size>> = {
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  furniture: { width: 460, height: 310 },
  leftDoor: DOOR_BOX,
  door: DOOR_BOX,
  chairs: { width: 205, height: 180 },
  kitchenTable: { width: 205, height: 110 },
};

const FURNITURE_THINGS: Readonly<Record<FurnitureThing, Box>> = {
  fridge: { x: 8, y: 12, width: 112, height: 290 },
  // with the pot on it
  stove: { x: 128, y: 110, width: 104, height: 196 },
  sink: { x: 288, y: 102, width: 116, height: 78 },
  wallCabinet: { x: 252, y: 6, width: 204, height: 92 },
  baseCabinet: { x: 236, y: 170, width: 220, height: 126 },
};
// in the picture of the chairs
const CHAIRS: Readonly<Record<ChairPart, Box>> = {
  chair1: { x: 3, y: 0, width: 62, height: 180 },
  chair2: { x: 71, y: 0, width: 62, height: 180 },
  chair3: { x: 139, y: 0, width: 62, height: 180 },
};
// from the left edge of the right door to the left edge of the table, which stands before the foot of the door
const TABLE_LEFT_OF_DOOR = 62;

// back to front
export function kitchenPictures(): readonly { readonly part: KitchenPart; readonly asset: Picture }[] {
  return [
    { part: 'wallpaper', asset: KITCHEN_WALLPAPER },
    { part: 'floor', asset: KITCHEN_FLOOR },
    { part: 'furniture', asset: KITCHEN_FURNITURE },
    { part: 'leftDoor', asset: DOOR },
    { part: 'door', asset: DOOR },
    { part: 'chairs', asset: KITCHEN_CHAIRS },
    { part: 'kitchenTable', asset: KITCHEN_TABLE },
  ];
}

export function kitchenLayout(width: number, height: number): KitchenLayout {
  const scale = roomScale(width, height);
  const furniture: Size = { width: scale * KITCHEN_SIZES.furniture.width, height: scale * KITCHEN_SIZES.furniture.height };
  const floorLine = (height * FURNITURE_FLOOR_LINE) / ROOM_HEIGHT;
  const door = doorBox(width, height);
  const atTable = (size: Size): Box => ({
    x: door.x - scale * TABLE_LEFT_OF_DOOR,
    y: floorLine - scale * size.height,
    width: scale * size.width,
    height: scale * size.height,
  });
  return {
    room: { x: 0, y: 0, width, height },
    ...wallpaperAndFloor(width, height),
    furniture: { x: (width - furniture.width) / 2, y: (height * FLOOR_BOX.y) / ROOM_HEIGHT + scale * (FURNITURE_FLOOR_LINE - FLOOR_BOX.y) - furniture.height, ...furniture },
    leftDoor: leftDoorBox(width, height),
    door,
    chairs: atTable(KITCHEN_SIZES.chairs),
    kitchenTable: atTable(KITCHEN_SIZES.kitchenTable),
  };
}

export function kitchenThingBox(thing: KitchenThing, width: number, height: number): Box {
  const { furniture, chairs } = kitchenLayout(width, height);
  const scale = roomScale(width, height);
  switch (thing) {
    case 'chair1':
    case 'chair2':
    case 'chair3':
      return partBox(chairs, CHAIRS[thing], scale);
    case 'fridge':
    case 'stove':
    case 'sink':
    case 'wallCabinet':
    case 'baseCabinet':
      return partBox(furniture, FURNITURE_THINGS[thing], scale);
  }
}
