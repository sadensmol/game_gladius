import type { Box, Size } from './room-geometry';

export type ShopLayout = {
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly shelves: Box;
  readonly shopCounter: Box;
  readonly leftDoor: Box;
};

export type ShopPart = keyof ShopLayout;

export const SHOP_SIZE: Size = { width: 0, height: 0 };
export const SHOP_APERTURE: Box = { x: 0, y: 0, width: 0, height: 0 };
export const SHOP_STREET_BOX: Box = { x: 0, y: 0, width: 0, height: 0 };
export const SHOP_STREET_APERTURE: Box = { x: 0, y: 0, width: 0, height: 0 };

export function shopBuildingBox(_width: number, _height: number): Box {
  return { x: 0, y: 0, width: 0, height: 0 };
}

export function shopDoorBox(_width: number, _height: number): Box {
  return { x: 0, y: 0, width: 0, height: 0 };
}

export function shopLayout(_width: number, _height: number): ShopLayout {
  return {
    wallpaper: { x: 0, y: 0, width: 0, height: 0 },
    floor: { x: 0, y: 0, width: 0, height: 0 },
    shelves: { x: 0, y: 0, width: 0, height: 0 },
    shopCounter: { x: 0, y: 0, width: 0, height: 0 },
    leftDoor: { x: 0, y: 0, width: 0, height: 0 },
  };
}

export function shopPictures(): readonly { readonly part: ShopPart; readonly asset: { readonly key: string; readonly url: string } }[] {
  return [];
}
