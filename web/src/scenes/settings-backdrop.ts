import type * as Phaser from 'phaser';

import { clockStripHeight } from './clock-place';

export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

export type SettingsBackdrop = { readonly layOut: (width: number, height: number, card: Rect) => void };

const CARD_PADDING = 24;
const BACKDROP_DEPTH = -1;

const WALL_TOP_COLOR = 0x1d2b45;
const WALL_BOTTOM_COLOR = 0x2f4a6b;
// colour bands instead of a gradient fill, which the Canvas renderer does not draw
const WALL_BANDS = 24;
const FLOOR_TOP_SHARE = 0.75;

const BEAM_COLOR = 0xffffff;
const BEAM_ALPHA = 0.05;
// each beam: the left and right of its top edge and of its foot on the floor, as shares of the window width
const BEAMS: readonly (readonly [number, number, number, number])[] = [
  [0.12, 0.2, 0.02, 0.42],
  [0.44, 0.52, 0.3, 0.74],
  [0.78, 0.86, 0.6, 1.02],
];

// the gold of the Gladius emblem and the orange of the title fighter's kimono
const GOLD_COLOR = 0xf0c04e;
const ORANGE_COLOR = 0xf28c28;
const GOLD_LINE_HEIGHT = 3;
const ORANGE_BAND_HEIGHT = 8;

const MAT_COLORS = [0xb8b07a, 0xa9a06a] as const;
const MAT_SEAM_COLOR = 0x7d7548;
const MATS_ACROSS_SHORT_SIDE = 8;
const MAT_SEAM_SHARE = 1 / 40;

const CARD_COLOR = 0xffffff;
const CARD_RADIUS = 20;
const CARD_RIM = 4;
const SHADOW_COLOR = 0x000000;
const SHADOW_ALPHA = 0.18;
const SHADOW_OFFSET = 6;

// window pixels: the card holds the part of the content inside the window, below the clock strip, padded
export function cardAround(content: Rect, width: number, height: number): Rect {
  const left = Math.max(0, content.x - CARD_PADDING);
  const right = Math.min(width, content.x + content.width + CARD_PADDING);
  const top = Math.max(clockStripHeight(width, height), content.y - CARD_PADDING);
  const bottom = Math.min(height, content.y + content.height + CARD_PADDING);
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

function mixColor(from: number, to: number, share: number): number {
  const channel = (shift: number): number => {
    const start = (from >> shift) & 0xff;
    const end = (to >> shift) & 0xff;
    return Math.round(start + (end - start) * share) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

function drawWall(graphics: Phaser.GameObjects.Graphics, width: number, floorTop: number): void {
  const band = floorTop / WALL_BANDS;
  for (let index = 0; index < WALL_BANDS; index += 1) {
    graphics.fillStyle(mixColor(WALL_TOP_COLOR, WALL_BOTTOM_COLOR, index / (WALL_BANDS - 1)));
    // one pixel of overlap hides seams between bands after scaling
    graphics.fillRect(0, index * band, width, band + 1);
  }
  graphics.fillStyle(BEAM_COLOR, BEAM_ALPHA);
  for (const [topLeft, topRight, footLeft, footRight] of BEAMS) {
    graphics.fillTriangle(topLeft * width, 0, topRight * width, 0, footRight * width, floorTop);
    graphics.fillTriangle(topLeft * width, 0, footRight * width, floorTop, footLeft * width, floorTop);
  }
}

function drawMats(graphics: Phaser.GameObjects.Graphics, width: number, height: number, floorTop: number): void {
  const mat = Math.max(1, Math.min(width, height) / MATS_ACROSS_SHORT_SIDE);
  const seam = Math.max(1, mat * MAT_SEAM_SHARE);
  for (let row = 0; floorTop + row * mat < height; row += 1) {
    const y = floorTop + row * mat;
    // tatami lie in a running bond: every other row starts half a mat earlier
    for (let index = 0, x = row % 2 === 0 ? 0 : -mat; x < width; index += 1, x += 2 * mat) {
      graphics.fillStyle(MAT_COLORS[(row + index) % 2] ?? MAT_COLORS[0]);
      graphics.fillRect(x, y, 2 * mat, mat);
      graphics.fillStyle(MAT_SEAM_COLOR);
      graphics.fillRect(x, y, seam, mat);
    }
    graphics.fillStyle(MAT_SEAM_COLOR);
    graphics.fillRect(0, y, width, seam);
  }
}

function drawCard(graphics: Phaser.GameObjects.Graphics, card: Rect): void {
  if (card.width <= 0 || card.height <= 0) {
    return;
  }
  const radius = Math.min(CARD_RADIUS, card.width / 2, card.height / 2);
  const rim = Math.min(CARD_RIM, card.height / 2);
  graphics.fillStyle(SHADOW_COLOR, SHADOW_ALPHA);
  graphics.fillRoundedRect(card.x + SHADOW_OFFSET, card.y + SHADOW_OFFSET, card.width, card.height, radius);
  // the white card lies a little lower on a gold one of the same shape, so only a gold rim shows at the top
  graphics.fillStyle(GOLD_COLOR);
  graphics.fillRoundedRect(card.x, card.y, card.width, card.height, radius);
  graphics.fillStyle(CARD_COLOR);
  graphics.fillRoundedRect(card.x, card.y + rim, card.width, card.height - rim, Math.min(radius, (card.height - rim) / 2));
}

export function addSettingsBackdrop(scene: Phaser.Scene): SettingsBackdrop {
  const graphics = scene.add.graphics().setDepth(BACKDROP_DEPTH);
  return {
    layOut: (width, height, card) => {
      const floorTop = height * FLOOR_TOP_SHARE;
      graphics.clear();
      drawWall(graphics, width, floorTop);
      drawMats(graphics, width, height, floorTop);
      graphics.fillStyle(ORANGE_COLOR);
      graphics.fillRect(0, floorTop - ORANGE_BAND_HEIGHT, width, ORANGE_BAND_HEIGHT);
      graphics.fillStyle(GOLD_COLOR);
      graphics.fillRect(0, floorTop - ORANGE_BAND_HEIGHT - GOLD_LINE_HEIGHT, width, GOLD_LINE_HEIGHT);
      drawCard(graphics, card);
    },
  };
}
