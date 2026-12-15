import type * as Phaser from 'phaser';

import type { Food } from './eating';

const RED = 0xd8423a;
const DARK_RED = 0xb3322b;
const GREEN = 0x3e8e57;
const BROWN = 0x9a6639;
const CRUST = 0xe9a13b;
const YELLOW = 0xf6d24a;
const BLUE = 0x2f6fbf;
const WHITE = 0xffffff;
const DARK = 0x5c3a1e;

const ICONS: Readonly<Record<Food, (icon: Phaser.GameObjects.Graphics) => unknown>> = {
  cake: (icon) => icon.fillStyle(CRUST).fillRect(-23, -10, 46, 35).fillStyle(WHITE).fillRect(-23, 3, 46, 6)
    .fillStyle(DARK_RED).fillRect(-23, 15, 46, 4).fillStyle(0xf3bace).fillRoundedRect(-25, -18, 50, 14, 6)
    .lineStyle(3, GREEN).lineBetween(0, -21, 5, -31).fillStyle(RED).fillCircle(0, -21, 6),
  burger: (icon) => icon.fillStyle(CRUST).fillRoundedRect(-24, -20, 48, 18, 10).fillStyle(GREEN).fillRect(-25, -2, 50, 5).fillStyle(BROWN).fillRect(-24, 3, 48, 12).fillStyle(CRUST).fillRect(-24, 15, 48, 8),
  fries: (icon) => icon.fillStyle(YELLOW).fillRect(-20, -27, 8, 40).fillRect(-5, -30, 8, 40).fillRect(10, -24, 8, 40).fillStyle(RED).fillRect(-25, 0, 50, 28),
  nuggets: (icon) => icon.fillStyle(CRUST).fillRoundedRect(-25, -20, 28, 25, 8).fillRoundedRect(2, -8, 27, 25, 8).fillRoundedRect(-22, 8, 28, 22, 8),
  cola: (icon) => icon.fillStyle(RED).fillRect(-18, -15, 36, 42).fillStyle(WHITE).fillRect(-22, -20, 44, 6).lineStyle(5, BLUE).lineBetween(0, -18, 9, -32),
  iceCream: (icon) => icon.fillStyle(CRUST).fillTriangle(-18, 3, 18, 3, 0, 30).fillStyle(WHITE).fillCircle(0, -10, 21),
  applePie: (icon) => icon.fillStyle(CRUST).fillRoundedRect(-26, -12, 52, 30, 8).lineStyle(3, BROWN).lineBetween(-10, -4, -5, 10).lineBetween(5, -4, 10, 10),
  apple: (icon) =>
    icon.fillStyle(RED).fillCircle(-8, 6, 17).fillCircle(8, 6, 17).lineStyle(5, DARK).lineBetween(0, -8, 4, -24).fillStyle(GREEN).fillEllipse(14, -19, 18, 9),
  milk: (icon) =>
    icon
      .fillStyle(WHITE)
      .lineStyle(3, BLUE)
      .fillRect(-14, -10, 28, 38)
      .strokeRect(-14, -10, 28, 38)
      .fillTriangle(-14, -10, 14, -10, 0, -28)
      .strokeTriangle(-14, -10, 14, -10, 0, -28)
      .fillStyle(BLUE)
      .fillRect(-14, 4, 28, 12),
  cookies: (icon) => {
    for (const [x, y] of [
      [-10, 10],
      [10, -8],
    ] as const) {
      icon.fillStyle(CRUST).lineStyle(3, BROWN).fillCircle(x, y, 18).strokeCircle(x, y, 18).fillStyle(DARK);
      icon.fillCircle(x - 7, y - 5, 3).fillCircle(x + 6, y - 6, 3).fillCircle(x, y + 7, 3);
    }
  },
  jam: (icon) => icon.fillStyle(DARK_RED).fillRoundedRect(-18, -12, 36, 38, 8).fillStyle(YELLOW).fillRect(-18, -24, 36, 11).fillStyle(WHITE).fillRect(-12, 0, 24, 14),
  pie: (icon) =>
    icon.fillStyle(BROWN).slice(0, 0, 30, 0, Math.PI).fillPath().fillStyle(CRUST).fillEllipse(0, 0, 64, 26).fillStyle(RED).fillEllipse(0, -1, 46, 14),
  cookedPasta: (icon) =>
    icon.fillStyle(YELLOW).fillCircle(-14, -4, 12).fillCircle(0, -10, 13).fillCircle(14, -4, 12).fillStyle(BLUE).slice(0, 0, 30, 0, Math.PI).fillPath(),
};

// in the middle of a round button with a radius of 50
export function drawFoodIcon(icon: Phaser.GameObjects.Graphics, food: Food): void {
  icon.clear();
  ICONS[food](icon);
}
