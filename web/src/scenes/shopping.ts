import type * as Phaser from 'phaser';

import { APPLE, MCDONALDS_DOOR, MILK, SHOPPING_COUNTER, SHOPPING_FLOOR, SHOPPING_WALLPAPER } from '../assets';
import type { InventoryEntry } from '../inventory';
import { showNotice } from '../notices';
import { fitTextWidth, type InventoryTexts, type ShopTexts } from '../texts';
import { clockStripHeight } from './clock-place';
import {
  type Box,
  DOOR_BOX,
  FLOOR_BOX,
  FURNITURE_FLOOR_LINE,
  leftDoorBox,
  ROOM_HEIGHT,
  roomScale,
  type Size,
  WALLPAPER_BOX,
  wallAndFloorTiles,
} from './room-geometry';
import { windowOrientation } from './window-orientation';

export type ShopPart = 'wallpaper' | 'floor' | 'leftDoor' | 'shopCounter';

export type ShopItem = 'apple' | 'milk';

export const SHOP_ITEMS: readonly ShopItem[] = ['apple', 'milk'];

export const SHOP_SIZES: Readonly<Record<ShopPart, Size>> = {
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  leftDoor: DOOR_BOX,
  shopCounter: { width: 320, height: 270 },
};

export type ShopLayout = Readonly<Record<ShopPart, Box>>;

export type ShopVisit = {
  readonly openCatalogue: () => void;
  readonly closeCatalogue: () => void;
  readonly isOpen: () => boolean;
  readonly layOut: () => void;
  readonly destroy: () => void;
};

export type ShopVisitOptions = {
  readonly acquire: (entry: InventoryEntry) => boolean;
  readonly onChange?: () => void;
};

const SHOP_ITEM_PICTURES: Readonly<Record<ShopItem, { readonly key: string; readonly url: string }>> = {
  apple: APPLE,
  milk: MILK,
};

const BOARD: Box = { x: 0, y: 0, width: 420, height: 360 };
const TITLE: Box = { x: 20, y: 12, width: 332, height: 40 };
const CLOSE: Box = { x: 364, y: 8, width: 48, height: 48 };
const TAKE: Box = { x: 90, y: 282, width: 240, height: 58 };
const FIRST_CARD: Box = { x: 24, y: 68, width: 174, height: 196 };
const CARD_GAP = 24;
const PICTURE_SIZE = 96;
const NAME_HEIGHT = 44;
const NAME_PADDING = 8;
const TITLE_FONT_SIZE = 28;
const NAME_FONT_SIZE = 22;
const TAKE_FONT_SIZE = 28;
const CLOSE_FONT_SIZE = 38;
const CATALOGUE_DEPTH = 2;
const BACKDROP_ALPHA = 0.5;
const DISABLED_ALPHA = 0.35;
const BORDER_WIDTH = 2;
const FRAME_WIDTH = 6;
const BOTTOM_RESERVE = 68;
const PORTRAIT_MARGIN = 24;
// in pixels: a button the finger must hit is never smaller than this
const MIN_TOUCH = 44;
const WHITE_COLOR = 0xffffff;
const BLACK_COLOR = 0x000000;
const BORDER_COLOR = 0xb9c6d2;
const TAKE_COLOR = 0x5fa05a;
const TEXT_STYLE = { fontFamily: 'sans-serif', color: '#000000' };
const TAKE_TEXT_STYLE = { fontFamily: 'sans-serif', fontStyle: 'bold', color: '#ffffff' };

export function shopPictures(): readonly { readonly part: ShopPart; readonly asset: { readonly key: string; readonly url: string } }[] {
  return [
    { part: 'wallpaper', asset: SHOPPING_WALLPAPER },
    { part: 'floor', asset: SHOPPING_FLOOR },
    { part: 'leftDoor', asset: MCDONALDS_DOOR },
    { part: 'shopCounter', asset: SHOPPING_COUNTER },
  ];
}

export function shopLayout(width: number, height: number): ShopLayout {
  const scale = roomScale(width, height);
  const { shopCounter } = SHOP_SIZES;
  const counterWidth = scale * shopCounter.width;
  const counterHeight = scale * shopCounter.height;
  return {
    ...wallAndFloorTiles(width, height),
    leftDoor: leftDoorBox(width, height),
    shopCounter: {
      x: (width - counterWidth) / 2 - scale * 50,
      y: (height * FURNITURE_FLOOR_LINE) / ROOM_HEIGHT - counterHeight,
      width: counterWidth,
      height: counterHeight,
    },
  };
}

export type ShoppingCatalogueLayout = {
  readonly board: Box;
  readonly title: Box;
  readonly cards: Readonly<Record<ShopItem, Box>>;
  readonly take: Box;
  readonly close: Box;
};

function touchBox(box: Box): Box {
  const width = Math.max(MIN_TOUCH, box.width);
  const height = Math.max(MIN_TOUCH, box.height);
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

// in window pixels; the take and close boxes are their touch targets
export function shoppingCatalogueLayout(width: number, height: number): ShoppingCatalogueLayout {
  const topInset = clockStripHeight(width, height);
  const availableHeight = Math.max(0, height - topInset - BOTTOM_RESERVE);
  // a tall window gives the board its width, so the names stay readable
  const scale = windowOrientation(width, height) === 'landscape'
    ? Math.min(roomScale(width, height), availableHeight / BOARD.height)
    : Math.max(0, Math.min((width - PORTRAIT_MARGIN) / BOARD.width, availableHeight / BOARD.height, Math.max(1, roomScale(width, height))));
  const left = (width - scale * BOARD.width) / 2;
  const top = topInset + Math.max(0, (availableHeight - scale * BOARD.height) / 2);
  const place = (box: Box): Box => ({
    x: left + scale * box.x,
    y: top + scale * box.y,
    width: scale * box.width,
    height: scale * box.height,
  });
  const cardBox = (index: number): Box =>
    place({
      ...FIRST_CARD,
      x: FIRST_CARD.x + index * (FIRST_CARD.width + CARD_GAP),
    });
  return {
    board: place(BOARD),
    title: place(TITLE),
    cards: {
      apple: cardBox(0),
      milk: cardBox(1),
    },
    take: touchBox(place(TAKE)),
    close: touchBox(place(CLOSE)),
  };
}

type PointerEventData = { readonly stopPropagation?: () => void };

export function startShopVisit(
  scene: Phaser.Scene,
  texts: ShopTexts,
  inventoryTexts: InventoryTexts,
  options: ShopVisitOptions,
): ShopVisit {
  let open = false;
  let chosen: ShopItem | undefined;
  let ui:
    | {
        readonly show: (selected: ShopItem | undefined, width: number, height: number) => void;
        readonly destroy: () => void;
      }
    | undefined;

  const stop = (event?: PointerEventData): void => {
    event?.stopPropagation?.();
  };

  const buildUi = () => {
    const addBox = (color: number, alpha = 1): Phaser.GameObjects.Rectangle =>
      scene.add.rectangle(0, 0, 1, 1, color, alpha).setDepth(CATALOGUE_DEPTH);
    const addWords = (words: string, style = TEXT_STYLE): Phaser.GameObjects.Text =>
      scene.add.text(0, 0, words, style).setOrigin(0.5).setDepth(CATALOGUE_DEPTH);

    const backdrop = addBox(BLACK_COLOR, BACKDROP_ALPHA)
      .setInteractive()
      .on('pointerdown', (_p: unknown, _x: number, _y: number, event?: PointerEventData) => stop(event));
    const board = addBox(WHITE_COLOR).setStrokeStyle(FRAME_WIDTH, BLACK_COLOR);
    const title = addWords(texts.title);
    const cards = SHOP_ITEMS.map((item) => ({
      item,
      box: addBox(WHITE_COLOR)
        .setInteractive()
        .on('pointerdown', (_p: unknown, _x: number, _y: number, event?: PointerEventData) => {
          stop(event);
          chosen = item;
          layOut();
        }),
      picture: scene.add.image(0, 0, `room-${SHOP_ITEM_PICTURES[item].key}`).setDepth(CATALOGUE_DEPTH),
      name: addWords(inventoryTexts.items[item]),
    }));
    const take = addBox(TAKE_COLOR)
      .setInteractive()
      .setStrokeStyle(BORDER_WIDTH, BLACK_COLOR)
      .on('pointerdown', (_p: unknown, _x: number, _y: number, event?: PointerEventData) => {
        stop(event);
        if (chosen === undefined) {
          showNotice('chooseDish');
          return;
        }
        if (options.acquire({ item: chosen })) {
          closeCatalogue();
        }
      });
    const takeWords = addWords(texts.take, TAKE_TEXT_STYLE);
    const close = addBox(WHITE_COLOR)
      .setInteractive()
      .setStrokeStyle(BORDER_WIDTH, BLACK_COLOR)
      .on('pointerdown', (_p: unknown, _x: number, _y: number, event?: PointerEventData) => {
        stop(event);
        closeCatalogue();
      });
    const closeSign = addWords('×');

    const fill = (rectangle: Phaser.GameObjects.Rectangle, box: Box): unknown =>
      rectangle.setPosition(box.x + box.width / 2, box.y + box.height / 2).setSize(box.width, box.height);
    const write = (words: Phaser.GameObjects.Text, box: Box, fontSize: number): void => {
      words.setPosition(box.x + box.width / 2, box.y + box.height / 2);
      fitTextWidth(words, fontSize, Math.max(1, box.width));
    };

    return {
      show: (selected: ShopItem | undefined, width: number, height: number): void => {
        const layout = shoppingCatalogueLayout(width, height);
        const scale = layout.board.width / BOARD.width;
        fill(backdrop, { x: 0, y: 0, width, height });
        fill(board, layout.board);
        write(title, layout.title, Math.max(14, scale * TITLE_FONT_SIZE));
        for (const { item, box, picture, name } of cards) {
          const place = layout.cards[item];
          const isSelected = selected === item;
          fill(box, place);
          box.setStrokeStyle(isSelected ? FRAME_WIDTH : BORDER_WIDTH, isSelected ? BLACK_COLOR : BORDER_COLOR);
          picture
            .setPosition(place.x + place.width / 2, place.y + (place.height - scale * NAME_HEIGHT) / 2)
            .setDisplaySize(scale * PICTURE_SIZE, scale * PICTURE_SIZE);
          const padding = scale * NAME_PADDING;
          write(
            name,
            { x: place.x + padding, y: place.y + place.height - scale * NAME_HEIGHT, width: place.width - 2 * padding, height: scale * NAME_HEIGHT },
            Math.max(12, scale * NAME_FONT_SIZE),
          );
        }
        fill(take, layout.take);
        write(takeWords, layout.take, Math.max(14, scale * TAKE_FONT_SIZE));
        for (const part of [take, takeWords]) {
          part.setAlpha(selected === undefined ? DISABLED_ALPHA : 1);
        }
        fill(close, layout.close);
        write(closeSign, layout.close, Math.max(16, scale * CLOSE_FONT_SIZE));
      },
      destroy: (): void => {
        const cardParts = cards.flatMap(({ box, picture, name }) => [box, picture, name]);
        for (const part of [backdrop, board, title, ...cardParts, take, takeWords, close, closeSign]) {
          part.destroy();
        }
      },
    };
  };

  const layOut = (): void => {
    if (!open) {
      ui?.destroy();
      ui = undefined;
      return;
    }
    const { width, height } = scene.scale;
    if (width <= 0 || height <= 0) {
      return;
    }
    ui ??= buildUi();
    ui.show(chosen, width, height);
  };

  const openCatalogue = (): void => {
    if (open) return;
    open = true;
    chosen = undefined;
    layOut();
    options.onChange?.();
  };

  const closeCatalogue = (): void => {
    if (!open) return;
    open = false;
    chosen = undefined;
    layOut();
    options.onChange?.();
  };

  return {
    openCatalogue,
    closeCatalogue,
    isOpen: () => open,
    layOut,
    destroy: () => {
      open = false;
      chosen = undefined;
      ui?.destroy();
      ui = undefined;
    },
  };
}
