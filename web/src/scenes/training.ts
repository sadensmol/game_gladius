import * as Phaser from 'phaser';

import { BED, BEDSIDE_TABLE, ROOM_FLOOR, ROOM_WALLPAPER } from '../assets';

export const TRAINING_SCENE_KEY = 'training';

export type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

export type RoomLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly bedsideTable: Box;
  readonly bed: Box;
};

type RoomPart = Exclude<keyof RoomLayout, 'room'>;

const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
// rasterised at twice the room size, so the pictures stay sharp when the room scales up
const RASTER_SCALE = 2;
// the table and the bed stand on this line of the room height
const FURNITURE_FLOOR_LINE = 550;

const ROOM_BOXES: Readonly<Record<RoomPart, Box>> = {
  wallpaper: { x: 0, y: 0, width: ROOM_WIDTH, height: 420 },
  floor: { x: 0, y: 420, width: ROOM_WIDTH, height: 180 },
  bedsideTable: { x: 24, y: 430, width: 110, height: 120 },
  bed: { x: 140, y: 370, width: 360, height: 180 },
};

// back to front: the furniture stands in front of the wall and the floor
const ROOM_PICTURES: readonly { readonly part: RoomPart; readonly asset: { readonly key: string; readonly url: string } }[] = [
  { part: 'wallpaper', asset: ROOM_WALLPAPER },
  { part: 'floor', asset: ROOM_FLOOR },
  { part: 'bedsideTable', asset: BEDSIDE_TABLE },
  { part: 'bed', asset: BED },
];

export function roomLayout(width: number, height: number): RoomLayout {
  const wallHeight = (height * ROOM_BOXES.floor.y) / ROOM_HEIGHT;
  // wallpaper and floor scale evenly to cover their part of the window; what does not fit is cut at the edge or hidden under the floor
  const cover = (box: Box, top: number, partHeight: number): Box => {
    const scale = Math.max(width / box.width, partHeight / box.height);
    return { x: 0, y: top, width: scale * box.width, height: scale * box.height };
  };
  // the furniture fits the window, so the table and the bed are never cut off
  const scale = Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
  const floorLine = (height * FURNITURE_FLOOR_LINE) / ROOM_HEIGHT;
  const stand = (box: Box): Box => ({
    x: scale * box.x,
    y: floorLine - scale * box.height,
    width: scale * box.width,
    height: scale * box.height,
  });
  return {
    room: { x: 0, y: 0, width, height },
    wallpaper: cover(ROOM_BOXES.wallpaper, 0, wallHeight),
    floor: cover(ROOM_BOXES.floor, wallHeight, height - wallHeight),
    bedsideTable: stand(ROOM_BOXES.bedsideTable),
    bed: stand(ROOM_BOXES.bed),
  };
}

export class TrainingScene extends Phaser.Scene {
  constructor() {
    super(TRAINING_SCENE_KEY);
  }

  preload(): void {
    for (const { part, asset } of ROOM_PICTURES) {
      const box = ROOM_BOXES[part];
      this.load.svg(asset.key, asset.url, { width: RASTER_SCALE * box.width, height: RASTER_SCALE * box.height });
    }
  }

  create(): void {
    const pictures = ROOM_PICTURES.map(({ part, asset }) => ({ part, image: this.add.image(0, 0, asset.key).setOrigin(0) }));
    const layOut = (width: number, height: number): void => {
      const layout = roomLayout(width, height);
      for (const { part, image } of pictures) {
        const box = layout[part];
        image.setPosition(box.x, box.y).setDisplaySize(box.width, box.height);
      }
    };
    layOut(this.scale.width, this.scale.height);

    const onResize = (gameSize: Phaser.Structs.Size): void => layOut(gameSize.width, gameSize.height);
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));
  }
}
