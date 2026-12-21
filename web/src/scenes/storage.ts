import {
  APPLE,
  CAKE,
  COOKED_PASTA,
  COOKIES,
  FRIDGE_OPEN,
  JAM,
  KIMONO,
  SCHOOL_UNIFORM,
  KITCHEN_BASE_CABINET_OPEN,
  KITCHEN_WALL_CABINET_OPEN,
  MILK,
  MUG,
  PASTA,
  PIE,
  PHONE,
  PLATE,
  SHAMPOO,
  SOAP,
  TOWEL,
  TOOTHBRUSH,
  WASH_CABINET_OPEN,
  WATER_BOTTLE,
} from '../assets';
import type { Size } from './room-geometry';

export type CabinetPart = 'wallCabinet' | 'baseCabinet';

// a part of a picture of furniture: open, it has its own picture over that one
export type BuiltInPart = CabinetPart | 'fridge' | 'washCabinet';

// the furniture that opens
export type HolderPart = 'bedsideTable' | 'wardrobe' | BuiltInPart;

// a thing that the character carries
export type ItemPart =
  | 'plate'
  | 'mug'
  | 'pasta'
  | 'apple'
  | 'milk'
  | 'cookies'
  | 'jam'
  | 'pie'
  | 'cake'
  | 'cookedPasta'
  | 'soap'
  | 'shampoo'
  | 'towel'
  | 'waterBottle'
  | 'phone'
  | 'toothbrush';

// a thing that the character puts on
export type ClothesPart = 'kimono' | 'schoolUniform';

export type StoredPart = ItemPart | ClothesPart;

type Picture = { readonly key: string; readonly url: string };

// a share of the width and of the height of the furniture
type Share = { readonly x: number; readonly y: number };

export type Stored = {
  readonly picture: Picture;
  // of the square picture, in the 800x600 room
  readonly size: number;
  // a dish stands on the stove
  readonly holder: HolderPart | 'stove';
  // the middle of the thing in its open furniture
  readonly place: Share;
};

export const STORED: Readonly<Record<StoredPart, Stored>> = {
  plate: { picture: PLATE, size: 60, holder: 'wallCabinet', place: { x: 0.6, y: 0.52 } },
  cookies: { picture: COOKIES, size: 60, holder: 'wallCabinet', place: { x: 0.897, y: 0.51 } },
  mug: { picture: MUG, size: 60, holder: 'baseCabinet', place: { x: 0.66, y: 0.65 } },
  jam: { picture: JAM, size: 60, holder: 'baseCabinet', place: { x: 0.5, y: 0.238 } },
  pasta: { picture: PASTA, size: 60, holder: 'fridge', place: { x: 0.518, y: 0.69 } },
  apple: { picture: APPLE, size: 60, holder: 'fridge', place: { x: 0.214, y: 0.469 } },
  milk: { picture: MILK, size: 60, holder: 'fridge', place: { x: 0.768, y: 0.469 } },
  cake: { picture: CAKE, size: 52, holder: 'fridge', place: { x: 0.5, y: 0.9 } },
  pie: { picture: PIE, size: 60, holder: 'stove', place: { x: 0.5, y: 0.1 } },
  cookedPasta: { picture: COOKED_PASTA, size: 60, holder: 'stove', place: { x: 0.5, y: 0.1 } },
  soap: { picture: SOAP, size: 60, holder: 'washCabinet', place: { x: 0.49, y: 0.58 } },
  shampoo: { picture: SHAMPOO, size: 60, holder: 'washCabinet', place: { x: 0.86, y: 0.58 } },
  kimono: { picture: KIMONO, size: 120, holder: 'wardrobe', place: { x: 0.5, y: 0.33 } },
  schoolUniform: { picture: SCHOOL_UNIFORM, size: 64, holder: 'wardrobe', place: { x: 0.7, y: 0.67 } },
  towel: { picture: TOWEL, size: 60, holder: 'wardrobe', place: { x: 0.3, y: 0.48 } },
  phone: { picture: PHONE, size: 40, holder: 'bedsideTable', place: { x: 0.35, y: 0.77 } },
  toothbrush: { picture: TOOTHBRUSH, size: 44, holder: 'washCabinet', place: { x: 0.12, y: 0.9 } },
  waterBottle: { picture: WATER_BOTTLE, size: 44, holder: 'fridge', place: { x: 0.5, y: 0.34 } },
};

export const STORED_PARTS: readonly StoredPart[] = ['plate', 'cookies', 'mug', 'jam', 'pasta', 'apple', 'milk', 'cake', 'waterBottle', 'soap', 'shampoo', 'kimono', 'schoolUniform', 'towel', 'toothbrush', 'phone'];

export const BUILT_IN: Readonly<Record<BuiltInPart, { readonly size: Size; readonly openPicture: Picture }>> = {
  wallCabinet: { size: { width: 204, height: 92 }, openPicture: KITCHEN_WALL_CABINET_OPEN },
  baseCabinet: { size: { width: 220, height: 126 }, openPicture: KITCHEN_BASE_CABINET_OPEN },
  fridge: { size: { width: 112, height: 290 }, openPicture: FRIDGE_OPEN },
  washCabinet: { size: { width: 164, height: 92 }, openPicture: WASH_CABINET_OPEN },
};

export function isBuiltIn(part: HolderPart): part is BuiltInPart {
  return part in BUILT_IN;
}
