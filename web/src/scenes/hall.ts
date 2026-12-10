import { DOOR, HALL_WALLPAPER, PET_CAT_SITTING, PET_DOG_SITTING, PET_RABBIT, ROOM_FLOOR, SOFA } from '../assets';
import type { Pet } from '../character';
import { type Box, DOOR_BOX, doorBox, FLOOR_BOX, FURNITURE_FLOOR_LINE, leftDoorBox, ROOM_HEIGHT, roomScale, type Size, WALLPAPER_BOX, wallpaperAndFloor } from './room-geometry';

export type HallLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly sofa: Box;
  readonly pet: Box;
  readonly door: Box;
  readonly leftDoor: Box;
};

export type HallPart = Exclude<keyof HallLayout, 'room'>;

type Picture = { readonly key: string; readonly url: string };

// the pet sits this far down the sofa
const SEAT_SHARE = 0.67;

// in the 800x600 room
export const HALL_SIZES: Readonly<Record<HallPart, Size>> = {
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  sofa: { width: 440, height: 230 },
  pet: { width: 170, height: 170 },
  door: DOOR_BOX,
  leftDoor: DOOR_BOX,
};

const SITTING_PETS: Readonly<Record<Exclude<Pet, 'none'>, Picture>> = {
  cat: PET_CAT_SITTING,
  dog: PET_DOG_SITTING,
  // the rabbit's picture already sits; its own key, because the setup screen has loaded it smaller
  rabbit: { key: `room-${PET_RABBIT.key}`, url: PET_RABBIT.url },
};

// back to front
export function hallPictures(pet: Pet): readonly { readonly part: HallPart; readonly asset: Picture }[] {
  const sittingPet = pet === 'none' ? [] : [{ part: 'pet', asset: SITTING_PETS[pet] } as const];
  return [
    { part: 'wallpaper', asset: HALL_WALLPAPER },
    { part: 'floor', asset: ROOM_FLOOR },
    { part: 'sofa', asset: SOFA },
    ...sittingPet,
    { part: 'door', asset: DOOR },
    { part: 'leftDoor', asset: DOOR },
  ];
}

export function hallLayout(width: number, height: number): HallLayout {
  const scale = roomScale(width, height);
  const inMiddle = ({ width: ownWidth, height: ownHeight }: Size, bottom: number): Box => ({
    x: (width - scale * ownWidth) / 2,
    y: bottom - scale * ownHeight,
    width: scale * ownWidth,
    height: scale * ownHeight,
  });
  const sofa = inMiddle(HALL_SIZES.sofa, (height * FURNITURE_FLOOR_LINE) / ROOM_HEIGHT);
  return {
    room: { x: 0, y: 0, width, height },
    ...wallpaperAndFloor(width, height),
    sofa,
    pet: inMiddle(HALL_SIZES.pet, sofa.y + SEAT_SHARE * sofa.height),
    door: doorBox(width, height),
    leftDoor: leftDoorBox(width, height),
  };
}
