import { DOOR, HALL_WALLPAPER, PET_CAT_SITTING, PET_CAT_WALKING, PET_DOG_SITTING, PET_DOG_WALKING, PET_RABBIT, PET_RABBIT_WALKING, ROOM_FLOOR, SOFA } from '../assets';
import type { Pet } from '../character';
import { BUTTON_INSET, BUTTON_PITCH, BUTTON_RADIUS } from './button-place';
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

export const HALL_WALKING_PETS = {
  cat: { picture: PET_CAT_WALKING, coat: 0xf2a341, outline: 0xe08a2e },
  dog: { picture: PET_DOG_WALKING, coat: 0xb07a45, outline: 0x8b5a2b },
  rabbit: { picture: PET_RABBIT_WALKING, coat: 0xd6d6d6, outline: 0xb5b5b5 },
} as const;

export type HallPetPose = {
  readonly box: Box;
  readonly walking: boolean;
  readonly direction: -1 | 1;
  readonly stride: number;
};

const PATROL_LEG_MS = ((HALL_SIZES.sofa.width - HALL_SIZES.pet.width) * 1_000) / 45;

export function hallPetPose(width: number, height: number, elapsedMs: number): HallPetPose {
  const { pet, sofa, door, leftDoor } = hallLayout(width, height);
  const scale = roomScale(width, height);
  if (scale <= 0 || elapsedMs <= 1_500) {
    return { box: pet, walking: false, direction: 1, stride: 0 };
  }
  const min = Math.max(leftDoor.x + leftDoor.width + 8 * scale, sofa.x, (BUTTON_INSET + BUTTON_PITCH + BUTTON_RADIUS + 8) * scale);
  const max = Math.max(min, Math.min(door.x - 8 * scale, sofa.x + sofa.width, width - (BUTTON_INSET + BUTTON_RADIUS + 8) * scale) - pet.width);
  const cycle = (0.5 + Math.max(0, elapsedMs - 1_900) / PATROL_LEG_MS) % 2;
  const share = cycle <= 1 ? cycle : 2 - cycle;
  const descent = Math.min(1, (elapsedMs - 1_500) / 400);
  const floorX = min + share * (max - min);
  return {
    box: {
      ...pet,
      x: descent < 1 ? Math.min(max, Math.max(min, pet.x + descent * (floorX - pet.x))) : floorX,
      y: pet.y + descent * (height * FURNITURE_FLOOR_LINE / ROOM_HEIGHT - pet.y - pet.height),
    },
    walking: true,
    direction: cycle < 1 ? 1 : -1,
    stride: Math.max(0, elapsedMs - 1_900) * 2 * Math.PI / 480,
  };
}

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
