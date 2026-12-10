import { KIMONO, KITCHEN_BASE_CABINET_OPEN, KITCHEN_WALL_CABINET_OPEN, MUG, PLATE } from '../assets';
import { kitchenLayout } from './kitchen';
import { type Box, roomScale } from './room-geometry';

export type CabinetPart = 'wallCabinet' | 'baseCabinet';

// the furniture that opens
export type HolderPart = 'bedsideTable' | 'wardrobe' | CabinetPart;

// a thing that the character carries
export type ItemPart = 'gi' | 'plate' | 'mug';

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
  readonly holder: HolderPart;
  // the middle of the thing in its open furniture
  readonly place: Share;
};

export const CABINET_PARTS: readonly CabinetPart[] = ['wallCabinet', 'baseCabinet'];

export const STORED_PARTS: readonly StoredPart[] = ['gi', 'plate', 'mug', 'kimono'];

export const STORED: Readonly<Record<StoredPart, Stored>> = {
  gi: { picture: KIMONO, size: 72, holder: 'bedsideTable', place: { x: 0.68, y: 0.17 } },
  plate: { picture: PLATE, size: 60, holder: 'wallCabinet', place: { x: 0.6, y: 0.52 } },
  mug: { picture: MUG, size: 60, holder: 'baseCabinet', place: { x: 0.66, y: 0.65 } },
  kimono: { picture: KIMONO, size: 120, holder: 'wardrobe', place: { x: 0.5, y: 0.33 } },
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
