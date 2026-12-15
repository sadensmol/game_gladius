import { APPLE, COOKIES, DOOR, SHOP_COUNTER, SHOP_FLOOR, SHOP_SHELVES, SHOP_WALLPAPER, SHOP_WATER_PICTURE, SOAP } from '../assets';
import { type Box, FLOOR_BOX, leftDoorBox, ROOM_HEIGHT, roomScale, type Size, wallAndFloorTiles } from './room-geometry';

export type ShopSku = 'waterBottle' | 'apple' | 'cookies' | 'soap';

export const SHOP_GOODS = [
  { sku: 'waterBottle', picture: SHOP_WATER_PICTURE },
  { sku: 'apple', picture: APPLE },
  { sku: 'cookies', picture: COOKIES },
  { sku: 'soap', picture: SOAP },
] as const satisfies readonly { readonly sku: ShopSku; readonly picture: { readonly key: string; readonly url: string } }[];

export type ShopLayout = {
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly shelves: Box;
  readonly shopCounter: Box;
  readonly leftDoor: Box;
};

export type ShopPart = keyof ShopLayout;

export const SHOP_SIZE: Size = { width: 460, height: 280 };
export const SHOP_APERTURE: Box = { x: 155, y: 100, width: 150, height: 180 };
export const SHOP_STREET_BOX: Box = { x: 1970, y: 140, width: 460, height: 280 };
export const SHOP_STREET_APERTURE: Box = { x: 2125, y: 240, width: 150, height: 180 };
export const SHOP_CHECKOUT_POINT = { x: 660, y: 375 };

export function shopBuildingBox(width: number, height: number): Box {
  const scale = roomScale(width, height);
  return { x: (width - SHOP_SIZE.width * scale) / 2, y: height * FLOOR_BOX.y / ROOM_HEIGHT - SHOP_SIZE.height * scale,
    width: SHOP_SIZE.width * scale, height: SHOP_SIZE.height * scale };
}

export function shopDoorBox(width: number, height: number): Box {
  const scale = roomScale(width, height);
  const facade = shopBuildingBox(width, height);
  return { x: facade.x + SHOP_APERTURE.x * scale, y: facade.y + SHOP_APERTURE.y * scale,
    width: SHOP_APERTURE.width * scale, height: SHOP_APERTURE.height * scale };
}

export function shopLayout(width: number, height: number): ShopLayout {
  const scale = roomScale(width, height);
  return {
    ...wallAndFloorTiles(width, height),
    shelves: { x: (width - 800 * scale) / 2 + 166 * scale, y: height * 420 / 600 - 260 * scale, width: 390 * scale, height: 260 * scale },
    shopCounter: { x: (width - 800 * scale) / 2 + (SHOP_CHECKOUT_POINT.x - 100) * scale, y: height * 420 / 600 + (SHOP_CHECKOUT_POINT.y - 175 - 420) * scale, width: 200 * scale, height: 350 * scale },
    leftDoor: leftDoorBox(width, height),
  };
}

export function shopPictures(): readonly { readonly part: ShopPart; readonly asset: { readonly key: string; readonly url: string } }[] {
  return [
    { part: 'wallpaper', asset: SHOP_WALLPAPER },
    { part: 'floor', asset: SHOP_FLOOR },
    { part: 'leftDoor', asset: DOOR },
    { part: 'shelves', asset: SHOP_SHELVES },
    { part: 'shopCounter', asset: SHOP_COUNTER },
  ];
}

export const SHOP_SIZES: Readonly<Record<ShopPart, Size>> = {
  wallpaper: { width: 800, height: 420 }, floor: { width: 800, height: 180 },
  leftDoor: { width: 150, height: 330 }, shelves: { width: 390, height: 260 }, shopCounter: { width: 200, height: 350 },
};
