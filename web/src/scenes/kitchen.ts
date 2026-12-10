import type { Box } from './room-geometry';

export type KitchenLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly furniture: Box;
  readonly leftDoor: Box;
};

export type KitchenPart = Exclude<keyof KitchenLayout, 'room'>;

type Picture = { readonly key: string; readonly url: string };

export function kitchenPictures(): readonly { readonly part: KitchenPart; readonly asset: Picture }[] {
  return [];
}

export function kitchenLayout(_width: number, _height: number): KitchenLayout {
  const none: Box = { x: 0, y: 0, width: 0, height: 0 };
  return { room: none, wallpaper: none, floor: none, furniture: none, leftDoor: none };
}
