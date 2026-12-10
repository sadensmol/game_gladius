import * as Phaser from 'phaser';

import {
  BED,
  BED_BOY,
  BED_GIRL,
  BEDSIDE_TABLE,
  BOY,
  BOY_HAIR,
  BOY_HOME_CLOTHES,
  BOY_MOVING_FRONT,
  BOY_MOVING_SIDE,
  EMBLEM,
  GIRL,
  GIRL_HAIR,
  GIRL_HOME_CLOTHES,
  GIRL_MOVING_FRONT,
  GIRL_MOVING_SIDE,
  ROOM_FLOOR,
  ROOM_WALLPAPER,
  ROOM_WALLPAPER_BLUE,
} from '../assets';
import { ADULT_AGE, type Character, CHARACTER_REGISTRY_KEY, type Gender } from '../character';
import { type AgeDetail, characterLook } from '../character-look';
import { DETAIL_PICTURES } from '../character-pictures';
import {
  AT_REST,
  heightAboveFloor,
  keepInside,
  moveOn,
  type PersonGait,
  personGait,
  type PersonMotion,
  personPose,
  startJump,
  type WalkLimits,
} from '../person-motion';
import { drawLimbs, PERSON_FRAME } from './person-limbs';
import { CHARACTER_SETUP_SCENE_KEY, TRAINING_SCENE_KEY } from './scene-keys';

export { TRAINING_SCENE_KEY };

export type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

export type RoomLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly bedsideTable: Box;
  readonly bed: Box;
  readonly emblem: Box;
};

export type ButtonName = 'left' | 'right' | 'up';

type RoomButtonName = ButtonName | 'settings';

// the centre and the radius of a round button, in window pixels
export type ButtonPlace = { readonly x: number; readonly y: number; readonly radius: number };

type RoomPart = Exclude<keyof RoomLayout, 'room'>;

type Button = { readonly circle: Phaser.GameObjects.Arc; readonly icon: Phaser.GameObjects.Triangle | Phaser.GameObjects.Graphics };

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

const BUTTON_RADIUS = 50;
// from the middle of a corner button to both edges of the window
const BUTTON_INSET = 70;
const BUTTON_PITCH = 120;
const BUTTON_ALPHA = 0.6;
const BUTTON_BORDER_WIDTH = 4;
const ARROW_WIDTH = 48;
const ARROW_HEIGHT = 40;
const WHITE_COLOR = 0xffffff;
const BLACK_COLOR = 0x000000;
// the arrow is drawn pointing up
const ARROW_ANGLES: Readonly<Record<ButtonName, number>> = { left: -90, right: 90, up: 0 };
const BUTTON_NAMES: readonly RoomButtonName[] = ['left', 'right', 'up', 'settings'];

// the person of the settings icon, from the middle of its button
const ICON_PERSON_X = -6;
const ICON_HEAD_Y = -17;
const ICON_HEAD_RADIUS = 13;
const ICON_SHOULDERS_Y = 22;
const ICON_SHOULDERS_RADIUS = 23;
// the gear at the shoulder of the person, on a white disc that keeps the two apart
const GEAR_X = 17;
const GEAR_Y = 15;
const GEAR_DISC_RADIUS = 17;
const GEAR_RADIUS = 10;
const GEAR_TOOTH_RADIUS = 14;
const GEAR_HOLE_RADIUS = 4;
const GEAR_TEETH = 8;

const WALLPAPERS: Readonly<Record<Gender, Picture>> = { girl: ROOM_WALLPAPER, boy: ROOM_WALLPAPER_BLUE };

const CHILD_BEDS: Readonly<Record<Gender, Picture>> = { girl: BED_GIRL, boy: BED_BOY };

type PersonPictures = {
  readonly body: Picture;
  readonly clothes: Picture;
  readonly hair: Picture;
  // the body in its clothes without arms and legs, facing the player and turned to the right
  readonly movingFront: Picture;
  readonly movingSide: Picture;
};

const PERSONS: Readonly<Record<Gender, PersonPictures>> = {
  girl: { body: GIRL, clothes: GIRL_HOME_CLOTHES, hair: GIRL_HAIR, movingFront: GIRL_MOVING_FRONT, movingSide: GIRL_MOVING_SIDE },
  boy: { body: BOY, clothes: BOY_HOME_CLOTHES, hair: BOY_HAIR, movingFront: BOY_MOVING_FRONT, movingSide: BOY_MOVING_SIDE },
};

// the eyes and the mouth of a person turned aside are this far from the middle, in units of the person's frame
const FACE_SHIFT = 12;
const FACE_DETAILS: readonly AgeDetail[] = ['cheeks', 'smile', 'laugh-lines', 'stubble', 'beard'];

// a moving person has no clothes layer, and the layers of its head turn with it
type LayerPlace = 'clothes' | 'face' | 'back-of-head' | 'head';

type PersonLayer = { readonly picture: Picture; readonly tint?: number; readonly place: LayerPlace };

type RoomPerson = { readonly gait: PersonGait; readonly show: (box: Box, motion: PersonMotion, scale: number) => void };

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

// own keys: the setup screen has loaded the same pictures smaller, and Phaser never loads a key twice
function roomKey({ key }: Picture): string {
  return `room-${key}`;
}

function detailPlace(detail: AgeDetail): LayerPlace {
  if (detail === 'ponytail' || detail === 'headband') {
    return 'back-of-head';
  }
  return FACE_DETAILS.includes(detail) ? 'face' : 'head';
}

// over the body, back to front, all in the same square frame
function personLayers(character: Character): readonly PersonLayer[] {
  const { clothes, hair } = PERSONS[character.gender];
  const look = characterLook(character.gender, character);
  return [
    { picture: clothes, place: 'clothes' },
    { picture: hair, tint: look.hairColor, place: 'head' },
    ...DETAIL_PICTURES[character.gender]
      .filter(({ detail }) => look.details.includes(detail))
      .map(({ detail, asset, tint }) => ({ picture: asset, tint: tint && look[tint], place: detailPlace(detail) })),
  ];
}

function roomScale(width: number, height: number): number {
  return Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
}

function personBox(width: number, height: number, heightShare: number): Box {
  const scale = roomScale(width, height);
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

// the drawing of a person never leaves the window
function walkLimits(width: number, height: number, heightShare: number): WalkLimits {
  const scale = roomScale(width, height);
  const box = personBox(width, height, heightShare);
  const margin = ((1 - PERSON_DRAWN_SHARE) / 2) * box.width;
  return { min: -(box.x + margin) / scale, max: (width - (box.x + box.width - margin)) / scale };
}

export function roomLayout(width: number, height: number): RoomLayout {
  const wallHeight = (height * ROOM_BOXES.floor.y) / ROOM_HEIGHT;
  // wallpaper and floor scale evenly to cover their part of the window; what does not fit is cut at the edge or hidden under the floor
  const cover = (box: Box, top: number, partHeight: number): Box => {
    const scale = Math.max(width / box.width, partHeight / box.height);
    return { x: 0, y: top, width: scale * box.width, height: scale * box.height };
  };
  // the furniture fits the window, so the table and the bed are never cut off
  const scale = roomScale(width, height);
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

export function buttonLayout(width: number, height: number): Readonly<Record<RoomButtonName, ButtonPlace>> {
  const scale = roomScale(width, height);
  const inset = BUTTON_INSET * scale;
  const place = (x: number, y = height - inset): ButtonPlace => ({ x, y, radius: BUTTON_RADIUS * scale });
  return {
    left: place(inset),
    right: place((BUTTON_INSET + BUTTON_PITCH) * scale),
    up: place(width - inset),
    settings: place(inset, inset),
  };
}

export class TrainingScene extends Phaser.Scene {
  private onFrame: (delta: number) => void = () => undefined;

  constructor() {
    super(TRAINING_SCENE_KEY);
  }

  preload(): void {
    const character: Character | undefined = this.registry.get(CHARACTER_REGISTRY_KEY);
    for (const { part, asset } of roomPictures(character)) {
      const box = ROOM_BOXES[part];
      this.load.svg(asset.key, asset.url, { width: RASTER_SCALE * box.width, height: RASTER_SCALE * box.height });
    }
    if (character !== undefined) {
      const { body, movingFront, movingSide } = PERSONS[character.gender];
      for (const picture of [body, movingFront, movingSide, ...personLayers(character).map((layer) => layer.picture)]) {
        this.load.svg(roomKey(picture), picture.url, { width: RASTER_SCALE * PERSON_SIZE, height: RASTER_SCALE * PERSON_SIZE });
      }
    }
  }

  create(): void {
    const character: Character | undefined = this.registry.get(CHARACTER_REGISTRY_KEY);
    const pictures = roomPictures(character).map(({ part, asset }) => ({
      part,
      image: this.add.image(0, 0, asset.key).setOrigin(0),
    }));
    const heightShare = character === undefined ? 1 : characterLook(character.gender, character).heightShare;
    const person = character === undefined ? undefined : this.addPerson(character);
    const buttons = character === undefined ? [] : BUTTON_NAMES.map((name) => ({ name, ...this.addButton(name) }));
    const held = { left: new Set<Phaser.Input.Pointer>(), right: new Set<Phaser.Input.Pointer>() };
    let motion = AT_REST;
    for (const { name, circle } of buttons) {
      if (name === 'settings') {
        circle.on('pointerdown', () => this.scene.start(CHARACTER_SETUP_SCENE_KEY));
        continue;
      }
      if (name === 'up') {
        circle.on('pointerdown', () => {
          motion = startJump(motion);
        });
        continue;
      }
      const fingers = held[name];
      const release = (pointer: Phaser.Input.Pointer): unknown => fingers.delete(pointer);
      circle
        .on('pointerdown', (pointer: Phaser.Input.Pointer) => fingers.add(pointer))
        .on('pointerup', release)
        .on('pointerout', release);
    }

    const placePerson = (width: number, height: number): void => {
      if (person === undefined) {
        return;
      }
      const scale = roomScale(width, height);
      // a window with no size has no limits: they would be NaN, and the character would never come back
      if (scale > 0) {
        motion = keepInside(motion, walkLimits(width, height, heightShare));
      }
      const box = personBox(width, height, heightShare);
      person.show({ ...box, x: box.x + scale * motion.offset }, motion, scale);
    };
    const layOut = (width: number, height: number): void => {
      const layout = roomLayout(width, height);
      for (const { part, image } of pictures) {
        const box = layout[part];
        image.setPosition(box.x, box.y).setDisplaySize(box.width, box.height);
      }
      placePerson(width, height);
      const places = buttonLayout(width, height);
      for (const { name, circle, icon } of buttons) {
        const { x, y, radius } = places[name];
        circle.setPosition(x, y).setDisplaySize(2 * radius, 2 * radius);
        icon.setPosition(x, y).setScale(radius / BUTTON_RADIUS);
      }
    };
    layOut(this.scale.width, this.scale.height);

    this.onFrame = (deltaMs) => {
      if (person === undefined) {
        return;
      }
      const left = held.left.size > 0;
      const right = held.right.size > 0;
      const direction = left === right ? 0 : right ? 1 : -1;
      motion = moveOn(motion, { direction, deltaMs, gait: person.gait });
      placePerson(this.scale.width, this.scale.height);
    };

    const onResize = (gameSize: Phaser.Structs.Size): void => layOut(gameSize.width, gameSize.height);
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));
  }

  override update(_time: number, delta: number): void {
    this.onFrame(delta);
  }

  // the box is where the person stands; a jump lifts it
  private addPerson(character: Character): RoomPerson {
    const { gender } = character;
    const gait = personGait(gender, character.age);
    const pictures = PERSONS[gender];
    const behind = this.add.graphics();
    const body = this.add.image(0, 0, roomKey(pictures.body)).setOrigin(0);
    const layers = personLayers(character).map(({ picture, tint, place }) => {
      const image = this.add.image(0, 0, roomKey(picture)).setOrigin(0);
      return { place, image: tint === undefined ? image : image.setTint(tint) };
    });
    const inFront = this.add.graphics();

    const show = (box: Box, motion: PersonMotion, scale: number): void => {
      const pose = personPose(motion, gait);
      const height = scale * heightAboveFloor(motion, gait);
      const y = box.y - height;
      const frameScale = box.width / PERSON_FRAME;
      const movingPicture = pose.turn === 0 ? pictures.movingFront : pictures.movingSide;
      body
        .setTexture(roomKey(pose.moving ? movingPicture : pictures.body))
        .setFlipX(pose.turn < 0)
        .setPosition(box.x, y)
        .setDisplaySize(box.width, box.height);
      for (const { place, image } of layers) {
        image
          .setVisible(place !== 'clothes' || !pose.moving)
          // the ponytail and the knot of the headband are drawn on the right, behind a head that turns left
          .setFlipX(place === 'back-of-head' ? pose.turn > 0 : pose.turn < 0)
          .setPosition(place === 'face' ? box.x + frameScale * FACE_SHIFT * pose.turn : box.x, y)
          .setDisplaySize(box.width, box.height);
      }
      for (const drawing of [behind, inFront]) {
        drawing.setPosition(box.x, y).setScale(frameScale);
      }
      // a window with no size has no scale
      drawLimbs({ behind, inFront }, { gender, pose, height: frameScale > 0 ? height / frameScale : 0, inJump: motion.jumpedMs !== undefined });
    };
    return { gait, show };
  }

  private addButton(name: RoomButtonName): Button {
    const circle = this.add
      .circle(0, 0, BUTTON_RADIUS, WHITE_COLOR, BUTTON_ALPHA)
      .setStrokeStyle(BUTTON_BORDER_WIDTH, BLACK_COLOR)
      .setInteractive();
    const icon =
      name === 'settings'
        ? this.addSettingsIcon()
        : this.add
            .triangle(0, 0, 0, ARROW_HEIGHT, ARROW_WIDTH / 2, 0, ARROW_WIDTH, ARROW_HEIGHT, BLACK_COLOR)
            .setAngle(ARROW_ANGLES[name]);
    return { circle, icon };
  }

  private addSettingsIcon(): Phaser.GameObjects.Graphics {
    const icon = this.add
      .graphics()
      .fillStyle(BLACK_COLOR)
      .fillCircle(ICON_PERSON_X, ICON_HEAD_Y, ICON_HEAD_RADIUS)
      .slice(ICON_PERSON_X, ICON_SHOULDERS_Y, ICON_SHOULDERS_RADIUS, Math.PI, 2 * Math.PI)
      .fillPath()
      .fillStyle(WHITE_COLOR)
      .fillCircle(GEAR_X, GEAR_Y, GEAR_DISC_RADIUS)
      .fillStyle(BLACK_COLOR)
      .beginPath();
    // every tooth has four corners: up, across the tip, down and across the gap to the next tooth
    for (let corner = 0; corner < 4 * GEAR_TEETH; corner += 1) {
      const radius = corner % 4 < 2 ? GEAR_TOOTH_RADIUS : GEAR_RADIUS;
      const angle = (2 * Math.PI * corner) / (4 * GEAR_TEETH);
      icon.lineTo(GEAR_X + radius * Math.cos(angle), GEAR_Y + radius * Math.sin(angle));
    }
    return icon.closePath().fillPath().fillStyle(WHITE_COLOR).fillCircle(GEAR_X, GEAR_Y, GEAR_HOLE_RADIUS);
  }
}
