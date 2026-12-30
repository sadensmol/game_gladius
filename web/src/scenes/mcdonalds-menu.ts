import type * as Phaser from 'phaser';

import { type Dish, DISHES } from '../mcdonalds-order';
import { fitTextWidth, type McDonaldsTexts } from '../texts';
import { clockStripHeight } from './clock-place';
import { DISH_PICTURES } from './mcdonalds-dishes';
import { type Box, roomScale } from './room-geometry';
import { closeTouchBox, touchBox } from './touch-target';
import { type Orientation, windowOrientation } from './window-orientation';

export type MenuLayout = {
  readonly scale: number;
  readonly board: Box;
  readonly dishes: Readonly<Record<Dish, Box>>;
  readonly order: Box;
  readonly close: Box;
};

export type Menu = {
  readonly show: (chosen: readonly Dish[], width: number, height: number) => void;
  readonly destroy: () => void;
};

export type MenuUses = { readonly toggle: (dish: Dish) => void; readonly order: () => void; readonly close: () => void };

// in the board: three columns of dishes in a wide window, two in a tall one; the wide cards give the names the
// room that the short wide window takes from the scale
type Board = { readonly size: Box; readonly columns: number; readonly firstDish: Box; readonly order: Box; readonly close: Box };
const BOARDS: Readonly<Record<Orientation, Board>> = {
  landscape: {
    size: { x: 0, y: 0, width: 1070, height: 470 },
    columns: 3,
    firstDish: { x: 15, y: 64, width: 340, height: 155 },
    order: { x: 395, y: 398, width: 280, height: 60 },
    close: { x: 1014, y: 8, width: 48, height: 48 },
  },
  portrait: {
    size: { x: 0, y: 0, width: 380, height: 631 },
    columns: 2,
    firstDish: { x: 15, y: 64, width: 170, height: 155 },
    order: { x: 50, y: 559, width: 280, height: 60 },
    close: { x: 324, y: 8, width: 48, height: 48 },
  },
};
const DISH_GAP = 10;
// the board keeps this much of the window free at its sides, in window pixels
const SIDE_MARGIN = 24;

const PICTURE_SIZE = 100;
const NAME_HEIGHT = 40;
const NAME_PADDING = 8;
const NAME_FONT_SIZE = 22;
const ORDER_FONT_SIZE = 30;
const CLOSE_FONT_SIZE = 40;
// in front of the buttons of the room
const MENU_DEPTH = 2;
const BACKDROP_ALPHA = 0.5;
const NO_DISH_ALPHA = 0.35;
// in pixels
const BORDER_WIDTH = 2;
const FRAME_WIDTH = 6;
const WHITE_COLOR = 0xffffff;
const BLACK_COLOR = 0x000000;
const BORDER_COLOR = 0xb9c6d2;
const ORDER_COLOR = 0xffc72c;
const TEXT_STYLE = { fontFamily: 'sans-serif', color: '#000000' };

// in window pixels; the order and close boxes are their touch targets
export function menuLayout(width: number, height: number): MenuLayout {
  const orientation = windowOrientation(width, height);
  const { size, columns, firstDish, order, close } = BOARDS[orientation];
  const available = Math.max(0, height - clockStripHeight(width, height));
  const scale = orientation === 'landscape'
    ? Math.max(0, Math.min(roomScale(width, height), available / size.height, (width - SIDE_MARGIN) / size.width))
    : Math.max(0, Math.min((width - SIDE_MARGIN) / size.width, available / size.height, Math.max(1, roomScale(width, height))));
  const left = (width - scale * size.width) / 2;
  const top = Math.max(clockStripHeight(width, height), (height - scale * size.height) / 2);
  const place = (box: Box): Box => ({ x: left + scale * box.x, y: top + scale * box.y, width: scale * box.width, height: scale * box.height });
  const dishBox = (dish: Dish): Box => {
    const index = DISHES.indexOf(dish);
    return place({
      ...firstDish,
      x: firstDish.x + (index % columns) * (firstDish.width + DISH_GAP),
      y: firstDish.y + Math.floor(index / columns) * (firstDish.height + DISH_GAP),
    });
  };
  return {
    scale,
    board: place(size),
    dishes: {
      burger: dishBox('burger'),
      fries: dishBox('fries'),
      nuggets: dishBox('nuggets'),
      cola: dishBox('cola'),
      iceCream: dishBox('iceCream'),
      applePie: dishBox('applePie'),
    },
    order: touchBox(place(order)),
    close: closeTouchBox(place(close), place(size), width),
  };
}

export function addMenu(scene: Phaser.Scene, texts: McDonaldsTexts, uses: MenuUses): Menu {
  const addBox = (color: number, alpha = 1): Phaser.GameObjects.Rectangle => scene.add.rectangle(0, 0, 1, 1, color, alpha).setDepth(MENU_DEPTH);
  const addWords = (words: string): Phaser.GameObjects.Text => scene.add.text(0, 0, words, TEXT_STYLE).setOrigin(0.5).setDepth(MENU_DEPTH);

  // a tap beside the board must not reach the room
  const backdrop = addBox(BLACK_COLOR, BACKDROP_ALPHA).setInteractive();
  const board = addBox(WHITE_COLOR).setStrokeStyle(FRAME_WIDTH, BLACK_COLOR);
  const cards = DISHES.map((dish) => ({
    dish,
    box: addBox(WHITE_COLOR)
      .setInteractive()
      .on('pointerdown', () => uses.toggle(dish)),
    picture: scene.add.image(0, 0, DISH_PICTURES[dish].key).setDepth(MENU_DEPTH),
    name: addWords(texts.dishes[dish]),
  }));
  const order = addBox(ORDER_COLOR).setInteractive().on('pointerdown', uses.order).setStrokeStyle(BORDER_WIDTH, BLACK_COLOR);
  const orderWords = addWords(texts.order);
  const close = addBox(WHITE_COLOR).setInteractive().on('pointerdown', uses.close).setStrokeStyle(BORDER_WIDTH, BLACK_COLOR);
  const closeSign = addWords('×');

  const fill = (rectangle: Phaser.GameObjects.Rectangle, box: Box): unknown =>
    rectangle.setPosition(box.x + box.width / 2, box.y + box.height / 2).setSize(box.width, box.height);
  const write = (words: Phaser.GameObjects.Text, box: Box, fontSize: number): void => {
    words.setPosition(box.x + box.width / 2, box.y + box.height / 2);
    fitTextWidth(words, fontSize, box.width);
  };

  const show = (chosen: readonly Dish[], width: number, height: number): void => {
    const layout = menuLayout(width, height);
    const { scale } = layout;
    fill(backdrop, { x: 0, y: 0, width, height });
    fill(board, layout.board);
    for (const { dish, box, picture, name } of cards) {
      const place = layout.dishes[dish];
      const isChosen = chosen.includes(dish);
      fill(box, place);
      box.setStrokeStyle(isChosen ? FRAME_WIDTH : BORDER_WIDTH, isChosen ? BLACK_COLOR : BORDER_COLOR);
      picture
        .setPosition(place.x + place.width / 2, place.y + (place.height - scale * NAME_HEIGHT) / 2)
        .setDisplaySize(scale * PICTURE_SIZE, scale * PICTURE_SIZE);
      const padding = scale * NAME_PADDING;
      write(
        name,
        { x: place.x + padding, y: place.y + place.height - scale * NAME_HEIGHT, width: place.width - 2 * padding, height: scale * NAME_HEIGHT },
        scale * NAME_FONT_SIZE,
      );
    }
    fill(order, layout.order);
    write(orderWords, layout.order, scale * ORDER_FONT_SIZE);
    for (const part of [order, orderWords]) {
      part.setAlpha(chosen.length > 0 ? 1 : NO_DISH_ALPHA);
    }
    fill(close, layout.close);
    write(closeSign, layout.close, scale * CLOSE_FONT_SIZE);
  };
  const destroy = (): void => {
    const cardParts = cards.flatMap(({ box, picture, name }) => [box, picture, name]);
    for (const part of [backdrop, board, ...cardParts, order, orderWords, close, closeSign]) {
      part.destroy();
    }
  };
  return { show, destroy };
}
