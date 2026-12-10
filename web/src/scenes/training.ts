import * as Phaser from 'phaser';

import {
  BED,
  BED_BOY,
  BED_GIRL,
  BEDSIDE_TABLE,
  BOY,
  BOY_HAIR,
  BOY_HOME_CLOTHES,
  EMBLEM,
  GIRL,
  GIRL_HAIR,
  GIRL_HOME_CLOTHES,
  ROOM_FLOOR,
  ROOM_WALLPAPER,
  ROOM_WALLPAPER_BLUE,
} from '../assets';
import { ADULT_AGE, type Character, CHARACTER_REGISTRY_KEY, type Gender } from '../character';
import { characterLook } from '../character-look';
import { DETAIL_PICTURES } from '../character-pictures';

export const TRAINING_SCENE_KEY = 'training';

export type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

export type RoomLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly bedsideTable: Box;
  readonly bed: Box;
  readonly emblem: Box;
};

type RoomPart = Exclude<keyof RoomLayout, 'room'>;

type Picture = { readonly key: string; readonly url: string };

const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
// rasterised at twice the room size, so the pictures stay sharp when the room scales up
const RASTER_SCALE = 2;
// the table and the bed stand on this line of the room height
const FURNITURE_FLOOR_LINE = 550;

const ROOM_BOXES: Readonly<Record<RoomPart, Box>> = {
  wallpaper: { x: 0, y: 0, width: ROOM_WIDTH, height: 420 },
  floor: { x: 0, y: 420, width: ROOM_WIDTH, height: 180 },
  bedsideTable: { x: 24, y: 370, width: 165, height: 180 },
  bed: { x: 195, y: 280, width: 540, height: 270 },
  emblem: { x: 267, y: 57, width: 266, height: 266 },
};

const PERSON_SIZE = 460;
// a person stands on this line of the room height, nearer than the furniture
const PERSON_FLOOR_LINE = 580;
// the top of a bed picture is mostly empty: the wall shows this share of its height, down to the mattress
const WALL_OVER_BED_SHARE = 0.37;
const EMBLEM_WALL_SHARE = 0.7;
const EMBLEM_MAX_WIDTH_SHARE = 0.5;
// the drawing of a person takes the middle 60 % of its square picture
const PERSON_DRAWN_SHARE = 0.6;

const WALLPAPERS: Readonly<Record<Gender, Picture>> = { girl: ROOM_WALLPAPER, boy: ROOM_WALLPAPER_BLUE };

const CHILD_BEDS: Readonly<Record<Gender, Picture>> = { girl: BED_GIRL, boy: BED_BOY };

const PERSONS: Readonly<Record<Gender, { readonly body: Picture; readonly clothes: Picture; readonly hair: Picture }>> = {
  girl: { body: GIRL, clothes: GIRL_HOME_CLOTHES, hair: GIRL_HAIR },
  boy: { body: BOY, clothes: BOY_HOME_CLOTHES, hair: BOY_HAIR },
};

// back to front: the furniture stands in front of the wall and the floor
function roomPictures(character: Character | undefined): readonly { readonly part: RoomPart; readonly asset: Picture }[] {
  return [
    { part: 'wallpaper', asset: character === undefined ? ROOM_WALLPAPER : WALLPAPERS[character.gender] },
    { part: 'floor', asset: ROOM_FLOOR },
    { part: 'bedsideTable', asset: BEDSIDE_TABLE },
    { part: 'bed', asset: character === undefined || character.age >= ADULT_AGE ? BED : CHILD_BEDS[character.gender] },
    { part: 'emblem', asset: EMBLEM },
  ];
}

// back to front, all in the same square frame, under own keys: the setup screen has loaded the same pictures smaller, and Phaser never loads a key twice
function personPictures(character: Character | undefined): readonly { readonly key: string; readonly url: string; readonly tint?: number }[] {
  if (character === undefined) {
    return [];
  }
  const { body, clothes, hair } = PERSONS[character.gender];
  const look = characterLook(character.gender, character);
  const pictures: readonly { readonly asset: Picture; readonly tint?: number }[] = [
    { asset: body },
    { asset: clothes },
    { asset: hair, tint: look.hairColor },
    ...DETAIL_PICTURES[character.gender]
      .filter(({ detail }) => look.details.includes(detail))
      .map(({ asset, tint }) => ({ asset, tint: tint && look[tint] })),
  ];
  return pictures.map(({ asset, tint }) => ({ key: `room-${asset.key}`, url: asset.url, tint }));
}

function personBox(width: number, height: number, heightShare: number): Box {
  const scale = Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
  const size = PERSON_SIZE * heightShare * scale;
  const drawnWidth = PERSON_DRAWN_SHARE * size;
  return {
    // right of the bed, or at the right edge of the window when there is no space
    x: Math.min(scale * (ROOM_BOXES.bed.x + ROOM_BOXES.bed.width), width - drawnWidth) - (size - drawnWidth) / 2,
    y: (height * PERSON_FLOOR_LINE) / ROOM_HEIGHT - size,
    width: size,
    height: size,
  };
}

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
  const bed = stand(ROOM_BOXES.bed);
  const freeWallHeight = bed.y + WALL_OVER_BED_SHARE * bed.height;
  const emblemSize = Math.min(EMBLEM_WALL_SHARE * freeWallHeight, EMBLEM_MAX_WIDTH_SHARE * width);
  return {
    room: { x: 0, y: 0, width, height },
    wallpaper: cover(ROOM_BOXES.wallpaper, 0, wallHeight),
    floor: cover(ROOM_BOXES.floor, wallHeight, height - wallHeight),
    bedsideTable: stand(ROOM_BOXES.bedsideTable),
    bed,
    emblem: { x: (width - emblemSize) / 2, y: (freeWallHeight - emblemSize) / 2, width: emblemSize, height: emblemSize },
  };
}

export class TrainingScene extends Phaser.Scene {
  constructor() {
    super(TRAINING_SCENE_KEY);
  }

  preload(): void {
    const character: Character | undefined = this.registry.get(CHARACTER_REGISTRY_KEY);
    for (const { part, asset } of roomPictures(character)) {
      const box = ROOM_BOXES[part];
      this.load.svg(asset.key, asset.url, { width: RASTER_SCALE * box.width, height: RASTER_SCALE * box.height });
    }
    for (const { key, url } of personPictures(character)) {
      this.load.svg(key, url, { width: RASTER_SCALE * PERSON_SIZE, height: RASTER_SCALE * PERSON_SIZE });
    }
  }

  create(): void {
    const character: Character | undefined = this.registry.get(CHARACTER_REGISTRY_KEY);
    const pictures = roomPictures(character).map(({ part, asset }) => ({
      part,
      image: this.add.image(0, 0, asset.key).setOrigin(0),
    }));
    const heightShare = character === undefined ? 1 : characterLook(character.gender, character).heightShare;
    const person = personPictures(character).map(({ key, tint }) => {
      const image = this.add.image(0, 0, key).setOrigin(0);
      return tint === undefined ? image : image.setTint(tint);
    });
    const layOut = (width: number, height: number): void => {
      const layout = roomLayout(width, height);
      for (const { part, image } of pictures) {
        const box = layout[part];
        image.setPosition(box.x, box.y).setDisplaySize(box.width, box.height);
      }
      const { x, y, width: personWidth, height: personHeight } = personBox(width, height, heightShare);
      for (const image of person) {
        image.setPosition(x, y).setDisplaySize(personWidth, personHeight);
      }
    };
    layOut(this.scale.width, this.scale.height);

    const onResize = (gameSize: Phaser.Structs.Size): void => layOut(gameSize.width, gameSize.height);
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));
  }
}
