import * as Phaser from 'phaser';

import {
  BED,
  BED_BOY,
  BED_GIRL,
  BEDSIDE_TABLE,
  BOY,
  BOY_HAIR,
  BOY_HOME_CLOTHES,
  DOOR,
  DOOR_OPEN,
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
import { AT_REST, heightAboveFloor, keepInside, moveOn, type PersonMotion, startJump, type WalkLimits } from '../person-motion';
import { HALL_SIZES, hallLayout, type HallPart, hallPictures } from './hall';
import { KITCHEN_SIZES, kitchenLayout, type KitchenPart, kitchenPictures } from './kitchen';
import {
  type Box,
  DOOR_BOX,
  doorBox,
  FLOOR_BOX,
  FURNITURE_FLOOR_LINE,
  leftDoorBox,
  ROOM_HEIGHT,
  ROOM_WIDTH,
  roomScale,
  type Size,
  WALLPAPER_BOX,
  wallpaperAndFloor,
} from './room-geometry';
import { CHARACTER_SETUP_SCENE_KEY, TRAINING_SCENE_KEY } from './scene-keys';

export { TRAINING_SCENE_KEY };

export type { Box };

export type RoomName = 'bedroom' | 'hall' | 'kitchen';

export type RoomLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly bedsideTable: Box;
  readonly bed: Box;
  readonly emblem: Box;
  readonly door: Box;
};

export type ButtonName = 'left' | 'right' | 'up';

type RoomButtonName = ButtonName | 'settings';

// the centre and the radius of a round button, in window pixels
export type ButtonPlace = { readonly x: number; readonly y: number; readonly radius: number };

type RoomPart = Exclude<keyof RoomLayout, 'room'>;

type PicturePart = RoomPart | HallPart | KitchenPart;

type DoorPart = 'door' | 'leftDoor';

type RoomDoor = { readonly part: DoorPart; readonly leadsTo: RoomName };

// the room to show, and the room the character comes from
type RoomData = { readonly room?: RoomName; readonly from?: RoomName };

type Button = { readonly circle: Phaser.GameObjects.Arc; readonly icon: Phaser.GameObjects.Triangle | Phaser.GameObjects.Graphics };

type Picture = { readonly key: string; readonly url: string };

type RoomPicture = {
  readonly part: PicturePart;
  readonly asset: Picture;
  // in the 800x600 room
  readonly size: Size;
  readonly place: (width: number, height: number) => Box;
};

// rasterised at twice the room size, so the pictures stay sharp when the room scales up
const RASTER_SCALE = 2;
// the door stands behind the furniture, in front of the wall
const DEPTHS: Readonly<Partial<Record<PicturePart, number>>> = { wallpaper: -2, floor: -2, door: -1, leftDoor: -1 };

// the left door leads one room back, the right door one room on
const DOORS: Readonly<Record<RoomName, readonly RoomDoor[]>> = {
  bedroom: [{ part: 'door', leadsTo: 'hall' }],
  hall: [
    { part: 'leftDoor', leadsTo: 'bedroom' },
    { part: 'door', leadsTo: 'kitchen' },
  ],
  kitchen: [{ part: 'leftDoor', leadsTo: 'hall' }],
};

const DOOR_PLACES: Readonly<Record<DoorPart, (width: number, height: number) => Box>> = { door: doorBox, leftDoor: leftDoorBox };

const ROOM_BOXES: Readonly<Record<RoomPart, Box>> = {
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  bedsideTable: { x: 24, y: 370, width: 165, height: 180 },
  bed: { x: 195, y: 280, width: 540, height: 270 },
  emblem: { x: 267, y: 57, width: 266, height: 266 },
  door: DOOR_BOX,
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
// between a door and the person that came through it
const BESIDE_DOOR_GAP = 10;

const BUTTON_RADIUS = 50;
// from the middle of a corner button to both edges of the window
const BUTTON_INSET = 70;
const BUTTON_PITCH = 120;
const BUTTON_ALPHA = 0.6;
const BUTTON_BORDER_WIDTH = 4;
const ARROW_WIDTH = 48;
const ARROW_HEIGHT = 40;
// from the tap on the hand to the next room
const DOOR_OPENS_MS = 500;
const WHITE_COLOR = 0xffffff;
const BLACK_COLOR = 0x000000;
// the arrow is drawn pointing up
const ARROW_ANGLES: Readonly<Record<ButtonName, number>> = { left: -90, right: 90, up: 0 };
// the left edge and the tip of each finger on the hand button, from its middle
const HAND_FINGERS: readonly (readonly [number, number])[] = [
  [-17, -24],
  [-7.7, -30],
  [1.6, -28],
  [11, -20],
];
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

const PERSONS: Readonly<Record<Gender, { readonly body: Picture; readonly clothes: Picture; readonly hair: Picture }>> = {
  girl: { body: GIRL, clothes: GIRL_HOME_CLOTHES, hair: GIRL_HAIR },
  boy: { body: BOY, clothes: BOY_HOME_CLOTHES, hair: BOY_HAIR },
};

// back to front: the furniture stands in front of the wall and the floor
function bedroomPictures(character: Character | undefined): readonly { readonly part: RoomPart; readonly asset: Picture }[] {
  return [
    { part: 'wallpaper', asset: character === undefined ? ROOM_WALLPAPER : WALLPAPERS[character.gender] },
    { part: 'floor', asset: ROOM_FLOOR },
    { part: 'bedsideTable', asset: BEDSIDE_TABLE },
    { part: 'bed', asset: character === undefined || character.age >= ADULT_AGE ? BED : CHILD_BEDS[character.gender] },
    { part: 'emblem', asset: EMBLEM },
    { part: 'door', asset: DOOR },
  ];
}

function placedPictures<Part extends PicturePart>(
  pictures: readonly { readonly part: Part; readonly asset: Picture }[],
  sizes: Readonly<Record<Part, Size>>,
  layout: (width: number, height: number) => Readonly<Record<Part, Box>>,
): readonly RoomPicture[] {
  return pictures.map(({ part, asset }) => ({ part, asset, size: sizes[part], place: (width, height) => layout(width, height)[part] }));
}

function roomPictures(room: RoomName, character: Character | undefined): readonly RoomPicture[] {
  switch (room) {
    case 'bedroom':
      return placedPictures(bedroomPictures(character), ROOM_BOXES, roomLayout);
    case 'hall':
      return placedPictures(hallPictures(character?.pet ?? 'none'), HALL_SIZES, hallLayout);
    case 'kitchen':
      return placedPictures(kitchenPictures(), KITCHEN_SIZES, kitchenLayout);
  }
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

// the left edge and the width of the drawing at the first place of the person
function drawnPerson(width: number, height: number, heightShare: number): Pick<Box, 'x' | 'width'> {
  const box = personBox(width, height, heightShare);
  return { x: box.x + ((1 - PERSON_DRAWN_SHARE) / 2) * box.width, width: PERSON_DRAWN_SHARE * box.width };
}

// the drawing of a person never leaves the window
function walkLimits(width: number, height: number, heightShare: number): WalkLimits {
  const scale = roomScale(width, height);
  const drawn = drawnPerson(width, height, heightShare);
  return { min: -drawn.x / scale, max: (width - drawn.x - drawn.width) / scale };
}

// any part of the drawn person is in front of the door
function isAtDoor(width: number, height: number, heightShare: number, motion: PersonMotion, part: DoorPart): boolean {
  const drawn = drawnPerson(width, height, heightShare);
  const left = drawn.x + roomScale(width, height) * motion.offset;
  const door = DOOR_PLACES[part](width, height);
  return left + drawn.width > door.x && left < door.x + door.width;
}

// beside the door, on the side of the middle of the room
function offsetBesideDoor(width: number, height: number, heightShare: number, part: DoorPart): number {
  const scale = roomScale(width, height);
  const drawn = drawnPerson(width, height, heightShare);
  const door = DOOR_PLACES[part](width, height);
  const gap = scale * BESIDE_DOOR_GAP;
  const left = part === 'leftDoor' ? door.x + door.width + gap : door.x - gap - drawn.width;
  return (left - drawn.x) / scale;
}

export function roomLayout(width: number, height: number): RoomLayout {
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
    ...wallpaperAndFloor(width, height),
    bedsideTable: stand(ROOM_BOXES.bedsideTable),
    bed,
    emblem: { x: (width - emblemSize) / 2, y: (freeWallHeight - emblemSize) / 2, width: emblemSize, height: emblemSize },
    door: doorBox(width, height),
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

// at the top left, one button place right of the corner
export function handButtonPlace(width: number, height: number): ButtonPlace {
  const scale = roomScale(width, height);
  return { x: (BUTTON_INSET + BUTTON_PITCH) * scale, y: BUTTON_INSET * scale, radius: BUTTON_RADIUS * scale };
}

export class TrainingScene extends Phaser.Scene {
  private onFrame: (delta: number) => void = () => undefined;

  constructor() {
    super(TRAINING_SCENE_KEY);
  }

  preload(): void {
    const character: Character | undefined = this.registry.get(CHARACTER_REGISTRY_KEY);
    // the pictures of all rooms, each once: the floor of the player's room is also in the hall
    const rooms = ['bedroom', 'hall', 'kitchen'] as const;
    const pictures = new Map(rooms.flatMap((room) => roomPictures(room, character)).map((picture) => [picture.asset.key, picture]));
    for (const { asset, size } of pictures.values()) {
      this.load.svg(asset.key, asset.url, { width: RASTER_SCALE * size.width, height: RASTER_SCALE * size.height });
    }
    for (const { key, url } of personPictures(character)) {
      this.load.svg(key, url, { width: RASTER_SCALE * PERSON_SIZE, height: RASTER_SCALE * PERSON_SIZE });
    }
    this.load.svg(DOOR_OPEN.key, DOOR_OPEN.url, { width: RASTER_SCALE * DOOR_BOX.width, height: RASTER_SCALE * DOOR_BOX.height });
  }

  create({ room = 'bedroom', from }: RoomData = {}): void {
    const character: Character | undefined = this.registry.get(CHARACTER_REGISTRY_KEY);
    const pictures = roomPictures(room, character).map(({ part, asset, place }) => ({
      part,
      place,
      image: this.add.image(0, 0, asset.key).setOrigin(0).setDepth(DEPTHS[part] ?? 0),
    }));
    const heightShare = character === undefined ? 1 : characterLook(character.gender, character).heightShare;
    const person = personPictures(character).map(({ key, tint }) => {
      const image = this.add.image(0, 0, key).setOrigin(0);
      return tint === undefined ? image : image.setTint(tint);
    });
    const buttons = character === undefined ? [] : BUTTON_NAMES.map((name) => ({ name, ...this.addButton(name) }));
    const hand = character === undefined ? undefined : this.addHandButton();
    const held = { left: new Set<Phaser.Input.Pointer>(), right: new Set<Phaser.Input.Pointer>() };
    const { width: startWidth, height: startHeight } = this.scale;
    // "Готово" names no room the character comes from, and then the player's room has no door to come out of
    const entry = DOORS[room].find(({ part, leadsTo }) => (from === undefined ? part === 'leftDoor' : leadsTo === from));
    const start =
      entry !== undefined && roomScale(startWidth, startHeight) > 0 ? offsetBesideDoor(startWidth, startHeight, heightShare, entry.part) : 0;
    let motion: PersonMotion = { ...AT_REST, offset: start };
    let doorAtHand: RoomDoor | undefined;
    // the door after the tap on the hand, and the time since then
    let opened: { readonly door: RoomDoor; readonly ms: number } | undefined;
    hand?.circle.on('pointerdown', () => {
      const door = doorAtHand;
      if (opened !== undefined || door === undefined) {
        return;
      }
      opened = { door, ms: 0 };
      pictures.find(({ part }) => part === door.part)?.image.setTexture(DOOR_OPEN.key);
    });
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
      const scale = roomScale(width, height);
      // a window with no size has no limits: they would be NaN, and the character would never come back
      if (scale > 0) {
        motion = keepInside(motion, walkLimits(width, height, heightShare));
      }
      const box = personBox(width, height, heightShare);
      for (const image of person) {
        image
          .setPosition(box.x + scale * motion.offset, box.y - scale * heightAboveFloor(motion))
          .setDisplaySize(box.width, box.height);
      }
      doorAtHand = DOORS[room].find(({ part }) => isAtDoor(width, height, heightShare, motion, part));
      const isHandShown = doorAtHand !== undefined;
      hand?.circle.setVisible(isHandShown);
      hand?.drawing.setVisible(isHandShown);
    };
    const layOut = (width: number, height: number): void => {
      for (const { image, place } of pictures) {
        const box = place(width, height);
        image.setPosition(box.x, box.y).setDisplaySize(box.width, box.height);
      }
      placePerson(width, height);
      const places = buttonLayout(width, height);
      for (const { name, circle, icon } of buttons) {
        const { x, y, radius } = places[name];
        circle.setPosition(x, y).setDisplaySize(2 * radius, 2 * radius);
        icon.setPosition(x, y).setScale(radius / BUTTON_RADIUS);
      }
      const { x, y, radius } = handButtonPlace(width, height);
      hand?.circle.setPosition(x, y).setDisplaySize(2 * radius, 2 * radius);
      hand?.drawing.setPosition(x, y).setScale(radius / BUTTON_RADIUS);
    };
    layOut(this.scale.width, this.scale.height);

    this.onFrame = (delta) => {
      const left = held.left.size > 0;
      const right = held.right.size > 0;
      const direction = left === right ? 0 : right ? 1 : -1;
      motion = moveOn(motion, direction, delta);
      placePerson(this.scale.width, this.scale.height);
      if (opened === undefined) {
        return;
      }
      const { door, ms } = opened;
      opened = { door, ms: ms + delta };
      if (ms < DOOR_OPENS_MS && opened.ms >= DOOR_OPENS_MS) {
        this.scene.restart({ room: door.leadsTo, from: room } satisfies RoomData);
      }
    };

    const onResize = (gameSize: Phaser.Structs.Size): void => layOut(gameSize.width, gameSize.height);
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));
  }

  override update(_time: number, delta: number): void {
    this.onFrame(delta);
  }

  private addButton(name: RoomButtonName): Button {
    const circle = this.addRoundButton();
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

  private addHandButton(): { readonly circle: Phaser.GameObjects.Arc; readonly drawing: Phaser.GameObjects.Graphics } {
    const circle = this.addRoundButton();
    const drawing = this.add.graphics();
    drawing.fillStyle(BLACK_COLOR).fillRoundedRect(-17, -2, 36, 32, 12);
    for (const [x, y] of HAND_FINGERS) {
      drawing.fillRoundedRect(x, y, 8, 8 - y, 4);
    }
    drawing.lineStyle(9, BLACK_COLOR).lineBetween(-12, 18, -26, 2).fillCircle(-26, 2, 4.5);
    return { circle, drawing };
  }

  private addRoundButton(): Phaser.GameObjects.Arc {
    return this.add
      .circle(0, 0, BUTTON_RADIUS, WHITE_COLOR, BUTTON_ALPHA)
      .setStrokeStyle(BUTTON_BORDER_WIDTH, BLACK_COLOR)
      .setInteractive();
  }
}
