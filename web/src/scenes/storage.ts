import {
  APPLE,
  COOKED_PASTA,
  COOKIES,
  JAM,
  KIMONO,
  KITCHEN_BASE_CABINET_OPEN,
  KITCHEN_WALL_CABINET_OPEN,
  MILK,
  MUG,
  PASTA,
  PIE,
  PLATE,
  SHAMPOO,
  SOAP,
  TOWEL,
} from '../assets';
import { kitchenLayout } from './kitchen';
import { type Box, roomScale } from './room-geometry';

export type CabinetPart = 'wallCabinet' | 'baseCabinet';

// the furniture that opens
export type HolderPart = 'bedsideTable' | 'wardrobe' | 'fridge' | 'washCabinet' | CabinetPart;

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
  | 'cookedPasta'
  | 'soap'
  | 'shampoo'
  | 'towel';

// a thing that the character puts on
export type ClothesPart = 'kimono';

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

export const CABINET_PARTS: readonly CabinetPart[] = ['wallCabinet', 'baseCabinet'];

export const STORED_PARTS: readonly StoredPart[] = ['plate', 'mug', 'kimono'];

export const STORED: Readonly<Record<StoredPart, Stored>> = {
  plate: { picture: PLATE, size: 60, holder: 'wallCabinet', place: { x: 0.6, y: 0.52 } },
  mug: { picture: MUG, size: 60, holder: 'baseCabinet', place: { x: 0.66, y: 0.65 } },
  kimono: { picture: KIMONO, size: 120, holder: 'wardrobe', place: { x: 0.5, y: 0.33 } },
  pasta: { picture: PASTA, size: 60, holder: 'fridge', place: { x: 0.5, y: 0.5 } },
  apple: { picture: APPLE, size: 60, holder: 'fridge', place: { x: 0.5, y: 0.5 } },
  milk: { picture: MILK, size: 60, holder: 'fridge', place: { x: 0.5, y: 0.5 } },
  cookies: { picture: COOKIES, size: 60, holder: 'wallCabinet', place: { x: 0.5, y: 0.5 } },
  jam: { picture: JAM, size: 60, holder: 'baseCabinet', place: { x: 0.5, y: 0.5 } },
  pie: { picture: PIE, size: 60, holder: 'stove', place: { x: 0.5, y: 0.5 } },
  cookedPasta: { picture: COOKED_PASTA, size: 60, holder: 'stove', place: { x: 0.5, y: 0.5 } },
  soap: { picture: SOAP, size: 60, holder: 'washCabinet', place: { x: 0.5, y: 0.5 } },
  shampoo: { picture: SHAMPOO, size: 60, holder: 'washCabinet', place: { x: 0.5, y: 0.5 } },
  towel: { picture: TOWEL, size: 60, holder: 'wardrobe', place: { x: 0.5, y: 0.5 } },
};

// where a cabinet is in the picture of the kitchen furniture
export const CABINETS: Readonly<Record<CabinetPart, { readonly box: Box; readonly openPicture: Picture }>> = {
  wallCabinet: { box: { x: 252, y: 6, width: 204, height: 92 }, openPicture: KITCHEN_WALL_CABINET_OPEN },
  baseCabinet: { box: { x: 236, y: 170, width: 220, height: 126 }, openPicture: KITCHEN_BASE_CABINET_OPEN },
};

export function cabinetBox(part: CabinetPart, width: number, height: number): Box {
  const scale = roomScale(width, height);
  const { furniture } = kitchenLayout(width, height);
  const { box } = CABINETS[part];
  return { x: furniture.x + scale * box.x, y: furniture.y + scale * box.y, width: scale * box.width, height: scale * box.height };
}
