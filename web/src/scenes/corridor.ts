import { CORRIDOR_WALLPAPER, DOOR, HOUSE_DOOR, KITCHEN_FLOOR, LIFT_DOORS, LIFT_FLOOR, LIFT_WALLPAPER } from '../assets';
import { type Box, DOOR_BOX, doorBox, FLOOR_BOX, leftDoorBox, roomScale, type Size, WALLPAPER_BOX, wallAndFloorTiles } from './room-geometry';

// the rooms with a lift: the corridor of the player's floor, the cabin and the ground floor
export type LiftRoomName = 'corridor' | 'lift' | 'ground';

export type CorridorLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  // the doors of the lift
  readonly door: Box;
  readonly leftDoor: Box;
};

export type CorridorPart = Exclude<keyof CorridorLayout, 'room'>;

type Picture = { readonly key: string; readonly url: string };

type PlacedPicture = { readonly part: CorridorPart; readonly asset: Picture };

// in the 800x600 room
export const CORRIDOR_SIZES: Readonly<Record<CorridorPart, Size>> = {
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  door: DOOR_BOX,
  leftDoor: DOOR_BOX,
};

// in the picture of the lift doors: the middle of the display
const SIGN_Y = 26;

// back to front
export function corridorPictures(room: LiftRoomName): readonly PlacedPicture[] {
  const lift: PlacedPicture = { part: 'door', asset: LIFT_DOORS };
  switch (room) {
    case 'corridor':
      return [{ part: 'wallpaper', asset: CORRIDOR_WALLPAPER }, { part: 'floor', asset: KITCHEN_FLOOR }, { part: 'leftDoor', asset: DOOR }, lift];
    case 'lift':
      return [{ part: 'wallpaper', asset: LIFT_WALLPAPER }, { part: 'floor', asset: LIFT_FLOOR }, lift];
    case 'ground':
      return [{ part: 'wallpaper', asset: CORRIDOR_WALLPAPER }, { part: 'floor', asset: KITCHEN_FLOOR }, { part: 'leftDoor', asset: HOUSE_DOOR }, lift];
  }
}

export function corridorLayout(width: number, height: number): CorridorLayout {
  return {
    room: { x: 0, y: 0, width, height },
    ...wallAndFloorTiles(width, height),
    door: doorBox(width, height),
    leftDoor: leftDoorBox(width, height),
  };
}

// the middle of the floor number over the lift, in window pixels
export function signPlace(width: number, height: number): { readonly x: number; readonly y: number } {
  const lift = doorBox(width, height);
  return { x: lift.x + lift.width / 2, y: lift.y + SIGN_Y * roomScale(width, height) };
}
