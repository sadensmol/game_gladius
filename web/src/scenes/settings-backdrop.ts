import type * as Phaser from 'phaser';

export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

export type SettingsBackdrop = { readonly layOut: (width: number, height: number, card: Rect) => void };

// window pixels: the card holds the part of the content inside the window, below the clock strip, padded
export function cardAround(_content: Rect, _width: number, _height: number): Rect {
  return { x: 0, y: 0, width: 0, height: 0 };
}

export function addSettingsBackdrop(_scene: Phaser.Scene): SettingsBackdrop {
  return { layOut: () => undefined };
}
