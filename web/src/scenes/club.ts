import type * as Phaser from 'phaser';

import { CLUB_DOOR, CLUB_FLOOR, CLUB_WALLPAPER, EMBLEM, FIGHTER } from '../assets';
import { fitTextWidth } from '../texts';
import { BUTTON_PITCH, BUTTON_RADIUS, type ButtonPlace } from './button-place';
import { clockStripHeight } from './clock-place';
import {
  type Box,
  DOOR_BOX,
  doorBox,
  FLOOR_BOX,
  FURNITURE_FLOOR_LINE,
  ROOM_HEIGHT,
  ROOM_WIDTH,
  roomScale,
  type Size,
  WALLPAPER_BOX,
  wallAndFloorTiles,
} from './room-geometry';

export type ClubPart = 'wallpaper' | 'floor' | 'emblem' | 'trainer' | 'door';

export const CLUB_WORLD_WIDTH = 2_400;
export const CLUB_TRAINING_X = CLUB_WORLD_WIDTH - ROOM_WIDTH;

type Picture = { readonly key: string; readonly url: string };

// what the trainer says, in a bubble over his head
export type Speech = {
  readonly say: (words: string) => void;
  readonly layOut: (width: number, height: number, shiftX?: number) => void;
  readonly setVisible: (visible: boolean) => void;
};

// in the 800x600 room
export const CLUB_SIZES: Readonly<Record<ClubPart, Size>> = {
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  // as in the player's room, which shows the same picture
  emblem: { width: 266, height: 266 },
  trainer: { width: 420, height: 420 },
  door: DOOR_BOX,
};

const TRAINER_X = 20;
const EMBLEM_BOX: Box = { x: 505, y: 125, width: 120, height: 120 };

// the middle of the bubble and the top of the trainer's head, as shares of his picture
const BUBBLE_X = 0.69;
const BUBBLE_BOTTOM = 0.11;
const SPEECH_FONT_SIZE = 30;
const SPEECH_WIDTH = 340;
const BUBBLE_PADDING = 12;
const BUBBLE_RADIUS = 14;
const BUBBLE_TAIL = 14;
const BUBBLE_BORDER = 3;
// in pixels
const MIN_SPEECH_FONT_SIZE = 12;
const WHITE_COLOR = 0xffffff;
const BLACK_COLOR = 0x000000;
const ACTION_BUTTON_INSET = 60;

// back to front
export function clubPictures(): readonly { readonly part: ClubPart; readonly asset: Picture }[] {
  return [
    { part: 'wallpaper', asset: CLUB_WALLPAPER },
    { part: 'floor', asset: CLUB_FLOOR },
    { part: 'emblem', asset: EMBLEM },
    { part: 'door', asset: CLUB_DOOR },
    // its own key, because the intro screen has loaded the fighter smaller
    { part: 'trainer', asset: { key: `room-${FIGHTER.key}`, url: FIGHTER.url } },
  ];
}

export function clubLayout(width: number, height: number): Readonly<Record<ClubPart, Box>> {
  const scale = roomScale(width, height);
  const left = (width - scale * ROOM_WIDTH) / 2;
  // from the floor up, as far as in the 800x600 room
  const inMiddle = (box: Box, line: number): Box => ({
    x: left + scale * box.x,
    y: (height * line) / ROOM_HEIGHT - scale * (line - box.y),
    width: scale * box.width,
    height: scale * box.height,
  });
  const { width: trainerWidth, height: trainerHeight } = CLUB_SIZES.trainer;
  const trainer = { x: TRAINER_X, y: FURNITURE_FLOOR_LINE - trainerHeight, width: trainerWidth, height: trainerHeight };
  return {
    ...wallAndFloorTiles(width, height),
    emblem: { ...inMiddle(EMBLEM_BOX, FLOOR_BOX.y), y: (height * (EMBLEM_BOX.y + EMBLEM_BOX.height / 2)) / ROOM_HEIGHT - scale * EMBLEM_BOX.height / 2 },
    trainer: inMiddle(trainer, FURNITURE_FLOOR_LINE),
    door: doorBox(width, height),
  };
}

export function pushUpButtonPlace(width: number, height: number): ButtonPlace {
  const scale = roomScale(width, height);
  const radius = Math.max(22, scale * BUTTON_RADIUS);
  return {
    x: Math.min(width - scale * (ACTION_BUTTON_INSET + BUTTON_PITCH), width - 3 * radius - 12),
    y: Math.min(height - scale * ACTION_BUTTON_INSET, height - radius - 8),
    radius,
  };
}

export function addSpeech(scene: Phaser.Scene, depth: number): Speech {
  const bubble = scene.add.graphics().setDepth(depth);
  const text = scene.add.text(0, 0, '', { fontFamily: 'sans-serif', color: '#000000', align: 'center' }).setOrigin(0.5, 1).setDepth(depth);

  const layOut = (width: number, height: number, shiftX = 0): void => {
    const scale = roomScale(width, height);
    const { trainer } = clubLayout(width, height);
    const x = trainer.x + BUBBLE_X * trainer.width + shiftX;
    const headTop = trainer.y + BUBBLE_BOTTOM * trainer.height;
    const padding = scale * BUBBLE_PADDING;
    // the bubble with its border stays below the clock strip: in a short window the words get smaller, never under
    // 12 px, and what still does not fit moves the bubble down
    const top = clockStripHeight(width, height) + scale * BUBBLE_BORDER;
    const fontSize = scale * SPEECH_FONT_SIZE;
    text.setFontSize(`${fontSize}px`);
    const fontByHeight = text.height > 0 ? (fontSize * Math.max(0, headTop - top - 2 * padding)) / text.height : fontSize;
    fitTextWidth(text, Math.max(MIN_SPEECH_FONT_SIZE, Math.min(fontSize, fontByHeight)), scale * SPEECH_WIDTH);
    const bottom = headTop + Math.max(0, top - (headTop - text.height - 2 * padding));
    text.setPosition(x, bottom - padding);
    const box = { x: x - text.width / 2 - padding, y: bottom - text.height - 2 * padding, width: text.width + 2 * padding, height: text.height + 2 * padding };
    const tail = scale * BUBBLE_TAIL;
    bubble
      .clear()
      .fillStyle(WHITE_COLOR)
      .lineStyle(scale * BUBBLE_BORDER, BLACK_COLOR)
      .fillRoundedRect(box.x, box.y, box.width, box.height, scale * BUBBLE_RADIUS)
      .strokeRoundedRect(box.x, box.y, box.width, box.height, scale * BUBBLE_RADIUS)
      .fillTriangle(x - tail, bottom - tail / 2, x + tail, bottom - tail / 2, x, bottom + tail)
      .lineBetween(x - tail, bottom, x, bottom + tail)
      .lineBetween(x + tail, bottom, x, bottom + tail);
  };
  return {
    // each sentence on its own line
    say: (words) => text.setText(words.replace('! ', '!\n')),
    layOut,
    setVisible: (visible) => { bubble.setVisible(visible); text.setVisible(visible); },
  };
}
