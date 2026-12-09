import * as Phaser from 'phaser';

export const TRAINING_SCENE_KEY = 'training';

export type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

export type RoomLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly bedsideTable: Box;
  readonly bed: Box;
};

const EMPTY_BOX: Box = { x: 0, y: 0, width: 0, height: 0 };

export function roomLayout(_width: number, _height: number): RoomLayout {
  return { room: EMPTY_BOX, wallpaper: EMPTY_BOX, floor: EMPTY_BOX, bedsideTable: EMPTY_BOX, bed: EMPTY_BOX };
}

export class TrainingScene extends Phaser.Scene {
  constructor() {
    super(TRAINING_SCENE_KEY);
  }
}
