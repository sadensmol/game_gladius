import type * as Phaser from 'phaser';

import { showNotice } from '../notices';
import { fitTextWidth, type ShopTexts } from '../texts';
import { clockStripHeight } from './clock-place';
import type { Box } from './room-geometry';
import { SHOP_GOODS, type ShopSku } from './shop';

export type ShopCatalogueLayout = {
  readonly board: Box;
  readonly title: Box;
  readonly status: Box;
  readonly goods: Readonly<Record<ShopSku, Box>>;
  readonly buy: Box;
  readonly return: Box;
  readonly close: Box;
};

export function shopCatalogueLayout(width: number, height: number): ShopCatalogueLayout {
  const columns = width >= 640 ? 4 : 2;
  const rows = 4 / columns;
  const boardWidth = Math.max(0, Math.min(720, width - 24));
  const boardHeight = Math.max(0, Math.min(height - clockStripHeight(width, height) - 16, rows * 170 + 164));
  const left = (width - boardWidth) / 2;
  const top = clockStripHeight(width, height) + Math.max(8, (height - clockStripHeight(width, height) - boardHeight) / 2);
  const cardWidth = Math.max(0, (boardWidth - 24 - (columns - 1) * 8) / columns);
  const cardHeight = Math.max(0, (boardHeight - 164 - (rows - 1) * 8) / rows);
  const card = (index: number): Box => ({ x: left + 12 + index % columns * (cardWidth + 8), y: top + 100 + Math.floor(index / columns) * (cardHeight + 8), width: cardWidth, height: cardHeight });
  const buttonWidth = Math.max(0, (boardWidth - 40) / 3);
  return {
    board: { x: left, y: top, width: boardWidth, height: boardHeight },
    title: { x: left + 12, y: top + 8, width: Math.max(0, boardWidth - 24), height: 30 },
    status: { x: left + 16, y: top + 40, width: Math.max(0, boardWidth - 32), height: 48 },
    goods: { waterBottle: card(0), apple: card(1), cookies: card(2), soap: card(3) },
    buy: { x: left + 12, y: top + boardHeight - 56, width: buttonWidth, height: 44 },
    return: { x: left + 20 + buttonWidth, y: top + boardHeight - 56, width: buttonWidth, height: 44 },
    close: { x: left + 28 + 2 * buttonWidth, y: top + boardHeight - 56, width: buttonWidth, height: 44 },
  };
}

export type ShopCatalogueActions = {
  readonly isOwned: (sku: ShopSku) => boolean;
  readonly buy: (sku: ShopSku) => boolean;
  readonly returnItem: (sku: ShopSku) => boolean;
  readonly unavailable?: boolean;
};

export function addShopCatalogue(scene: Phaser.Scene, texts: ShopTexts, onClose: () => void, actions?: ShopCatalogueActions): {
  readonly open: () => void;
  readonly close: () => void;
  readonly isOpen: () => boolean;
  readonly layOut: () => void;
  readonly destroy: () => void;
} {
  let opened = false;
  let retired = false;
  let chosen: ShopSku | undefined;
  const unavailable = actions === undefined || actions.unavailable === true;
  const backdrop = scene.add.rectangle(0, 0, 1, 1, 0x182b32, 0.55).setDepth(4);
  const board = scene.add.rectangle(0, 0, 1, 1, 0xffffff).setStrokeStyle(3, 0x233f46).setDepth(5);
  const title = scene.add.text(0, 0, texts.name, { fontFamily: 'sans-serif', color: '#000000', fontStyle: 'bold' }).setOrigin(0.5).setDepth(5);
  const status = scene.add.text(0, 0, texts.unavailable, { fontFamily: 'sans-serif', color: '#334b4a', align: 'center' }).setOrigin(0.5).setDepth(5);
  const cards = SHOP_GOODS.map(({ sku, picture }) => ({
    sku,
    hit: scene.add.rectangle(0, 0, 1, 1, 0xf6f3e9).setDepth(5),
    picture: scene.add.image(0, 0, picture.key).setDepth(5),
    label: scene.add.text(0, 0, texts.items[sku], { fontFamily: 'sans-serif', color: '#000000' }).setOrigin(0.5).setDepth(5),
  }));
  const buttons = (['buy', 'return', 'close'] as const).map((part) => ({
    part,
    hit: scene.add.rectangle(0, 0, 1, 1, part === 'buy' ? 0xd6e8d4 : 0xffffff).setStrokeStyle(2, 0x233f46).setDepth(5),
    label: scene.add.text(0, 0, texts[part], { fontFamily: 'sans-serif', color: '#000000' }).setOrigin(0.5).setDepth(5),
  }));
  const objects = [backdrop, board, title, status, ...cards.flatMap(({ hit, picture, label }) => [hit, picture, label]), ...buttons.flatMap(({ hit, label }) => [hit, label])];
  const buttonActive = (part: 'buy' | 'return' | 'close'): boolean => {
    if (part === 'close' || unavailable || chosen === undefined) return true;
    const owned = actions.isOwned(chosen);
    return part === 'return' ? owned : !owned;
  };
  const close = (): void => {
    const wasOpen = opened;
    opened = false;
    chosen = undefined;
    for (const object of objects) object.setVisible(false);
    backdrop.disableInteractive();
    for (const { hit } of [...cards, ...buttons]) hit.disableInteractive();
    if (wasOpen && !retired) onClose();
  };
  const layOut = (): void => {
    if (retired || !opened) return;
    const { width, height } = scene.scale;
    const layout = shopCatalogueLayout(width, height);
    const visible = width >= 240 && Object.values(layout.goods).every((box) => box.width >= 44 && box.height >= 44);
    if (!visible) { close(); return; }
    for (const object of objects) object.setVisible(visible);
    status.setVisible(unavailable);
    backdrop.setPosition(width / 2, height / 2).setSize(width, height).setDisplaySize(width, height);
    backdrop.setInteractive();
    board.setPosition(layout.board.x + layout.board.width / 2, layout.board.y + layout.board.height / 2).setSize(layout.board.width, layout.board.height).setDisplaySize(layout.board.width, layout.board.height);
    title.setPosition(width / 2, layout.title.y + layout.title.height / 2);
    fitTextWidth(title, 24, layout.title.width);
    status.setPosition(width / 2, layout.status.y + layout.status.height / 2).setWordWrapWidth(layout.status.width);
    fitTextWidth(status, 16, layout.status.width);
    for (const { sku, hit, picture, label } of cards) {
      const box = layout.goods[sku];
      hit.setPosition(box.x + box.width / 2, box.y + box.height / 2).setSize(box.width, box.height).setDisplaySize(box.width, box.height).setStrokeStyle(chosen === sku ? 4 : 1, chosen === sku ? 0x2467a8 : 0x80958b);
      hit.setInteractive();
      const side = Math.max(0, Math.min(100, box.width - 20, box.height - 38));
      picture.setPosition(box.x + box.width / 2, box.y + (box.height - 30) / 2).setDisplaySize(side, side);
      label.setPosition(box.x + box.width / 2, box.y + box.height - 18);
      fitTextWidth(label, 20, box.width - 12);
    }
    for (const { part, hit, label } of buttons) {
      const box = layout[part];
      const active = buttonActive(part);
      hit.setPosition(box.x + box.width / 2, box.y + box.height / 2).setSize(box.width, box.height).setDisplaySize(box.width, box.height).setVisible(active);
      if (active) hit.setInteractive(); else hit.disableInteractive();
      label.setPosition(box.x + box.width / 2, box.y + box.height / 2).setVisible(active);
      fitTextWidth(label, 18, box.width - 12);
    }
  };
  for (const { sku, hit } of cards) hit.on('pointerdown', () => {
    if (retired || !opened || !hit.visible) return;
    chosen = sku;
    layOut();
  });
  for (const { part, hit } of buttons) hit.on('pointerdown', () => {
    if (retired || !opened || !hit.visible) return;
    if (part === 'close') { close(); return; }
    if (chosen === undefined) { showNotice('chooseShopItem'); return; }
    if (unavailable) {
      showNotice(part === 'return' && chosen === 'waterBottle' ? 'waterReturnRefused' : 'shopUnavailable');
      return;
    }
    if (part === 'buy') {
      if (actions.buy(chosen)) close();
      else layOut();
      return;
    }
    if (actions.returnItem(chosen)) close();
    else layOut();
  });
  close();
  return {
    open: () => { if (!retired) { opened = true; chosen = undefined; layOut(); } },
    close,
    isOpen: () => opened,
    layOut,
    // at scene shutdown Phaser has already destroyed these objects, and changing their input then throws
    destroy: () => { retired = true; opened = false; chosen = undefined; for (const object of objects) object.destroy(); },
  };
}
