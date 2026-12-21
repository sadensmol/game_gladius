import type * as Phaser from 'phaser';

import { MCDONALDS_COUNTER, MCDONALDS_DOOR, MCDONALDS_FLOOR, MCDONALDS_TABLE, MCDONALDS_WALLPAPER } from '../assets';
import { closeMenu, type Dish, eatNext, NO_ORDER, openMenu, type Order, passTime, placeOrder, takeNext, toggleDish } from '../mcdonalds-order';
import { showNotice } from '../notices';
import { fitTextWidth, type McDonaldsTexts } from '../texts';
import { leftShare } from './eating';
import { DISH_PICTURES } from './mcdonalds-dishes';
import { addMenu, type Menu } from './mcdonalds-menu';
import { metroSignPlace } from './metro-rooms';
import {
  type Box,
  DOOR_BOX,
  doorBox,
  FLOOR_BOX,
  FURNITURE_FLOOR_LINE,
  leftDoorBox,
  ROOM_HEIGHT,
  roomScale,
  type Size,
  WALLPAPER_BOX,
  wallAndFloorTiles,
} from './room-geometry';

export { DISH_PICTURES };

export type McDonaldsLayout = {
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly counter: Box;
  readonly table: Box;
  readonly leftDoor: Box;
};

export type McDonaldsPart = keyof McDonaldsLayout;

export type McDonaldsHandPart = Extract<McDonaldsPart, 'counter' | 'table'>;

type Picture = { readonly key: string; readonly url: string };

type Point = { readonly x: number; readonly y: number };

// one visit: from the menu to the last dish
export type McDonaldsVisit = {
  readonly isHandShown: (part: McDonaldsHandPart) => boolean;
  // the place of the button that eats the food in the hand is free
  readonly isFoodButtonFree: () => boolean;
  readonly openMenu: () => void;
  readonly isMenuOpen: () => boolean;
  readonly eatNext: () => void;
  readonly passTime: (ms: number) => void;
  readonly sync?: (order: Order) => void;
  readonly layOut: () => void;
  // the dish that the character eats is at its mouth
  readonly placeEaten: (mouth: Point) => void;
  // the shown buttons of the visit, which other controls keep clear of
  readonly targets: () => readonly Box[];
};

// in the 800x600 room
export const MCDONALDS_SIZES: Readonly<Record<McDonaldsPart, Size>> = {
  wallpaper: WALLPAPER_BOX,
  floor: FLOOR_BOX,
  counter: { width: 350, height: 310 },
  table: { width: 205, height: 170 },
  leftDoor: DOOR_BOX,
};

// the table and its food are in front of the character, and behind the buttons
export const TABLE_DEPTH = 0.5;
// the table stands on the line of the character's feet
const TABLE_FLOOR_LINE = 580;
// in the picture of the table: where the dishes stand, and the middles of the first and the last of six
const TRAY_LINE = 46;
const TRAY_LEFT = 35;
const TRAY_RIGHT = 170;
const TRAY_PITCH = 40;
const TRAY_DISH_SIZE = 40;
const EATEN_DISH_SIZE = 60;
const SIGN_DEPTH = -2;
const SIGN_STYLE = { fontFamily: 'sans-serif', fontStyle: 'bold', color: '#ffffff', backgroundColor: '#9e1b22', padding: { x: 10, y: 4 } };

// back to front
export function mcdonaldsPictures(): readonly { readonly part: McDonaldsPart; readonly asset: Picture }[] {
  return [
    { part: 'wallpaper', asset: MCDONALDS_WALLPAPER },
    { part: 'floor', asset: MCDONALDS_FLOOR },
    { part: 'leftDoor', asset: MCDONALDS_DOOR },
    { part: 'counter', asset: MCDONALDS_COUNTER },
    { part: 'table', asset: MCDONALDS_TABLE },
  ];
}

// in window pixels
export function mcdonaldsLayout(width: number, height: number): McDonaldsLayout {
  const scale = roomScale(width, height);
  const stand = (size: Size, x: number, floorLine: number): Box => ({
    x,
    y: (height * floorLine) / ROOM_HEIGHT - scale * size.height,
    width: scale * size.width,
    height: scale * size.height,
  });
  const { counter, table } = MCDONALDS_SIZES;
  const door = doorBox(width, height);
  return {
    ...wallAndFloorTiles(width, height),
    counter: stand(counter, (width - scale * counter.width) / 2, FURNITURE_FLOOR_LINE),
    // at the right end, where the other rooms have a door
    table: stand(table, door.x + door.width - scale * table.width, TABLE_FLOOR_LINE),
    leftDoor: leftDoorBox(width, height),
  };
}

// the middle of a dish on the tray, in window pixels
function trayPlace(index: number, count: number, width: number, height: number): Point {
  const { table } = mcdonaldsLayout(width, height);
  const scale = roomScale(width, height);
  const pitch = count > 1 ? Math.min(TRAY_PITCH, (TRAY_RIGHT - TRAY_LEFT) / (count - 1)) : 0;
  const x = (TRAY_LEFT + TRAY_RIGHT) / 2 + pitch * (index - (count - 1) / 2);
  return { x: table.x + scale * x, y: table.y + scale * (TRAY_LINE - TRAY_DISH_SIZE / 2) };
}

function signWords(order: Order, { cooking, enjoy }: McDonaldsTexts): string | undefined {
  switch (order.step) {
    case 'cooking':
      return `${cooking} · ${Math.ceil(order.leftMs / 1000)}`;
    case 'served':
      return enjoy;
    case 'none':
    case 'choosing':
      return undefined;
  }
}

export type McDonaldsVisitOptions = {
  readonly state: { order: Order };
  readonly accept: (dish: Dish) => boolean;
  readonly nearTable: () => boolean;
  readonly managed?: {
    readonly open: () => void;
    readonly close: () => void;
    readonly toggle: (dish: Dish) => void;
    readonly order: () => void;
    readonly eatNext: () => void;
    readonly takeaway: () => void;
  };
};

export function startMcDonaldsVisit(scene: Phaser.Scene, texts: McDonaldsTexts, options?: McDonaldsVisitOptions): McDonaldsVisit {
  let order = options?.state.order ?? NO_ORDER;
  let menu: Menu | undefined;
  // the dishes on the tray, and the one that the character eats
  const food = new Map<Dish, Phaser.GameObjects.Image>();
  let sign: Phaser.GameObjects.Text | undefined;
  let shownSign = '';
  const takeaway = options === undefined ? undefined : {
    hit: scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.95).setStrokeStyle(2, 0x000000).setDepth(1).setVisible(false),
    text: scene.add.text(0, 0, texts.takeaway, { fontFamily: 'sans-serif', color: '#000000' }).setOrigin(0.5).setDepth(1).setVisible(false),
  };
  takeaway?.hit.on('pointerdown', () => {
    if (!options?.nearTable()) return;
    if (options.managed !== undefined) { options.managed.takeaway(); return; }
    const candidate = takeNext(order);
    if (candidate.dish !== undefined && options.accept(candidate.dish)) change(candidate.order);
  });

  const showMenu = (width: number, height: number): void => {
    if (order.step !== 'choosing') {
      menu?.destroy();
      menu = undefined;
      return;
    }
    menu ??= addMenu(scene, texts, {
      toggle: (dish) => { if (options?.managed !== undefined) options.managed.toggle(dish); else change(toggleDish(order, dish)); },
      order: () => {
        if (order.step === 'choosing' && order.dishes.length === 0) {
          showNotice('chooseDish');
          if (options?.managed !== undefined) return;
        }
        if (options?.managed !== undefined) options.managed.order(); else change(placeOrder(order));
      },
      close: () => { if (options?.managed !== undefined) options.managed.close(); else change(closeMenu(order)); },
    });
    menu.show(order.dishes, width, height);
  };
  const showFood = (width: number, height: number): void => {
    const tray = order.step === 'served' ? order.tray : [];
    const eaten = order.step === 'served' ? order.eating?.dish : undefined;
    for (const [dish, image] of food) {
      if (dish !== eaten && !tray.includes(dish)) {
        image.destroy();
        food.delete(dish);
      }
    }
    const size = roomScale(width, height) * TRAY_DISH_SIZE;
    tray.forEach((dish, index) => {
      const image = food.get(dish) ?? scene.add.image(0, 0, DISH_PICTURES[dish].key).setDepth(TABLE_DEPTH);
      food.set(dish, image);
      const { x, y } = trayPlace(index, tray.length, width, height);
      const shift = options?.managed === undefined ? 0
        : (width - 800 * roomScale(width, height)) / 2 + mcdonaldsLayout(800, 600).table.x * roomScale(width, height)
          - mcdonaldsLayout(width, height).table.x;
      image.setPosition(x + shift, y).setDisplaySize(size, size);
    });
  };
  const showSign = (width: number, height: number): void => {
    const words = signWords(order, texts);
    // each change draws the text again
    const wanted = words === undefined ? '' : `${words} ${width}x${height}`;
    if (wanted === shownSign) {
      return;
    }
    shownSign = wanted;
    sign?.setVisible(words !== undefined);
    if (words !== undefined) {
      sign ??= scene.add.text(0, 0, '', SIGN_STYLE).setOrigin(0.5, 0).setDepth(SIGN_DEPTH);
      const { x, y, fontSize, maxWidth } = metroSignPlace(width, height);
      sign.setText(words).setPosition(x, y);
      fitTextWidth(sign, fontSize, maxWidth);
    }
  };
  const layOut = (): void => {
    const { width, height } = scene.scale;
    showMenu(width, height);
    showFood(width, height);
    showSign(width, height);
    if (takeaway !== undefined) {
      const visible = order.step === 'served' && order.eating === undefined && order.tray.length > 0 && options?.nearTable() === true;
      const original = mcdonaldsLayout(width, height).table;
      const table = options?.managed === undefined ? original : { ...original,
        x: (width - 800 * roomScale(width, height)) / 2 + mcdonaldsLayout(800, 600).table.x * roomScale(width, height) };
      const x = table.x + table.width / 2;
      const y = table.y - 28;
      takeaway.hit.setVisible(visible).setPosition(x, y).setSize(Math.max(132, Math.min(table.width, 180)), 44);
      takeaway.text.setVisible(visible).setPosition(x, y);
      fitTextWidth(takeaway.text, 18, Math.max(116, Math.min(table.width, 180) - 16));
      if (visible) takeaway.hit.setInteractive(); else takeaway.hit.disableInteractive();
    }
  };
  const change = (next: Order): void => {
    if (next !== order) {
      order = next;
      if (options !== undefined) options.state.order = next;
      layOut();
    }
  };
  return {
    isHandShown: (part) => order.step === (part === 'counter' ? 'none' : 'served'),
    isFoodButtonFree: () => order.step === 'none' || order.step === 'cooking',
    openMenu: () => { if (options?.managed !== undefined) options.managed.open(); else change(openMenu(order)); },
    isMenuOpen: () => order.step === 'choosing',
    eatNext: () => { if (options?.managed !== undefined) options.managed.eatNext(); else change(eatNext(order)); },
    passTime: (ms) => change(passTime(order, ms)),
    sync: (next) => change(next),
    layOut,
    targets: () => takeaway?.hit.visible === true ? [{
      x: takeaway.hit.x - takeaway.hit.displayWidth / 2, y: takeaway.hit.y - takeaway.hit.displayHeight / 2,
      width: takeaway.hit.displayWidth, height: takeaway.hit.displayHeight,
    }] : [],
    placeEaten: ({ x, y }) => {
      if (order.step !== 'served' || order.eating === undefined) {
        return;
      }
      const { dish, ms } = order.eating;
      const size = roomScale(scene.scale.width, scene.scale.height) * EATEN_DISH_SIZE * leftShare(ms);
      food.get(dish)?.setPosition(x, y).setDisplaySize(size, size);
    },
  };
}
