import type { Box } from './room-geometry';
import type * as Phaser from 'phaser';
import type { Inventory, InventoryItem, InventorySlot } from '../inventory';
import { DISHES } from '../mcdonalds-order';
import { fitTextWidth, type Texts } from '../texts';
import { type Food, isFood } from './eating';
import { drawFoodIcon } from './food-icons';
import type { ItemPart } from './storage';
import { BUTTON_ALPHA, BUTTON_BORDER_WIDTH, BUTTON_INSET, BUTTON_PITCH, BUTTON_RADIUS, type ButtonPlace } from './button-place';
import { clockStripHeight } from './clock-place';
import { roomScale } from './room-geometry';

// a window whose shorter side is below this is a phone: the inventory hides behind its button
const PHONE_SIDE = 600;
const SLOT_GAP = 8;
const CARD_PADDING = 12;
const CARD_MARGIN = 8;
// the row of the caption and the close mark, then the desktop keys and the hint under the slots
const CARD_TOP_ROW = 48;
const KEY_ROW = 16;
const HINT_ROW = 44;
const CLOSE_SIDE = 44;
// the widest caption of the bar in larger windows; the card caption gets at least this room beside the close mark
const CAPTION_ROOM = 280;
const CARD_RIM = 0x233f46;
const COVER_DEPTH = 11;
const CARD_DEPTH = 12;
const CARD_CONTENT_DEPTH = 13;
const BAR_DEPTH = 1;

function slotSide(width: number): number {
  return Math.max(44, Math.min(56, width / 10));
}

export function inventoryLayout(width: number, height: number): readonly Box[] {
  if (width <= 0 || height <= 0) return [];
  const panel = inventoryPanelLayout(width, height);
  if (panel !== undefined) return panel.slots;
  const side = slotSide(width);
  return [0, 1, 2, 3].map((slot) => ({
    x: width / 2 - (4 * side + 18) / 2 + slot * (side + 6),
    y: height - 80,
    width: side, height: side,
  }));
}

export type InventoryPanelLayout = { readonly card: Box; readonly slots: readonly Box[]; readonly close: Box };

export function inventoryButtonPlace(width: number, height: number): ButtonPlace | undefined {
  if (width <= 0 || height <= 0 || Math.min(width, height) >= PHONE_SIDE) return undefined;
  const scale = roomScale(width, height);
  const inset = BUTTON_INSET * scale;
  const radius = Math.max(22, BUTTON_RADIUS * scale);
  return { x: Math.max(inset, radius + 8), y: height - inset - Math.max(BUTTON_PITCH * scale, 2 * radius + 8), radius };
}

export function inventoryPanelLayout(width: number, height: number): InventoryPanelLayout | undefined {
  const button = inventoryButtonPlace(width, height);
  if (button === undefined) return undefined;
  const side = slotSide(width);
  const row = 4 * side + 3 * SLOT_GAP;
  const cardWidth = Math.min(width - 2 * CARD_MARGIN, Math.max(row + 2 * CARD_PADDING, CARD_PADDING + CAPTION_ROOM + 4 + CLOSE_SIDE));
  const cardHeight = CARD_TOP_ROW + side + KEY_ROW + HINT_ROW + CARD_MARGIN;
  const y = Math.max(clockStripHeight(width, height) + 4, button.y - button.radius - CARD_MARGIN - cardHeight);
  const card = { x: (width - cardWidth) / 2, y, width: cardWidth, height: cardHeight };
  return {
    card,
    slots: [0, 1, 2, 3].map((slot) => ({ x: (width - row) / 2 + slot * (side + SLOT_GAP), y: y + CARD_TOP_ROW, width: side, height: side })),
    close: { x: card.x + cardWidth - CLOSE_SIDE, y, width: CLOSE_SIDE, height: CLOSE_SIDE },
  };
}

export type ContextualItemAction = { readonly label: string; readonly use: () => void };

type InventoryView = {
  readonly slotsVisible: boolean;
  readonly actionX?: number;
  readonly actionY?: number;
  readonly actionWidth?: number;
  readonly action?: ContextualItemAction;
  readonly onCardOpen?: () => void;
};

// select tells whether it applied the tap; an applied tap closes the phone card
export function addInventoryBar(scene: Phaser.Scene, texts: Texts, select: (slot: InventorySlot) => boolean): {
  readonly show: (inventory: Inventory, view: InventoryView) => void;
  readonly targets: () => readonly ButtonPlace[];
  readonly cardOpen: boolean;
} {
  let isCardOpen = false;
  let shown: { readonly inventory: Inventory; readonly view: InventoryView } | undefined;
  const redraw = (): void => { if (shown !== undefined) draw(shown.inventory, shown.view); };
  const setCardOpen = (open: boolean): void => {
    isCardOpen = open;
    redraw();
    if (isCardOpen) shown?.view.onCardOpen?.();
  };
  const slots = ([0, 1, 2, 3] as const).map((slot) => ({
    hit: scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.9).setDepth(BAR_DEPTH).setInteractive().on('pointerdown', () => {
      if (select(slot) && isCardOpen) setCardOpen(false);
    }),
    icon: scene.add.graphics().setDepth(BAR_DEPTH),
    number: undefined as Phaser.GameObjects.Text | undefined,
  }));
  const caption = scene.add.text(0, 0, '', { fontFamily: 'sans-serif', color: '#000000', backgroundColor: '#ffffff', align: 'center' }).setOrigin(0.5, 1).setDepth(BAR_DEPTH);
  let hint: Phaser.GameObjects.Text | undefined;
  const actionHit = scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.95).setDepth(2).setVisible(false);
  const actionText = scene.add.text(0, 0, '', { fontFamily: 'sans-serif', color: '#000000' }).setOrigin(0.5).setDepth(2).setVisible(false);
  let action: ContextualItemAction | undefined;
  actionHit.on('pointerdown', () => action?.use());
  const cover = scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.001).setDepth(COVER_DEPTH).setVisible(false)
    .on('pointerdown', () => setCardOpen(false));
  const card = scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.96).setStrokeStyle(2, CARD_RIM).setDepth(CARD_DEPTH).setVisible(false);
  const close = scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.001).setDepth(CARD_CONTENT_DEPTH).setVisible(false)
    .on('pointerdown', () => setCardOpen(false));
  const closeMark = scene.add.graphics().setDepth(CARD_CONTENT_DEPTH).setVisible(false);
  const button = scene.add.circle(0, 0, BUTTON_RADIUS, 0xffffff, BUTTON_ALPHA).setStrokeStyle(BUTTON_BORDER_WIDTH, 0x000000)
    .setDepth(BAR_DEPTH).setVisible(false).on('pointerdown', () => setCardOpen(!isCardOpen));
  const buttonIcon = scene.add.graphics().setDepth(BAR_DEPTH).setVisible(false);
  const draw = (inventory: Inventory, view: InventoryView): void => {
    const { width, height } = scene.scale;
    const place = view.slotsVisible ? inventoryButtonPlace(width, height) : undefined;
    const panel = place === undefined ? undefined : inventoryPanelLayout(width, height);
    if (panel === undefined) isCardOpen = false;
    const onCard = panel !== undefined && isCardOpen;
    const slotsShown = view.slotsVisible && (panel === undefined || onCard);
    const contentDepth = panel === undefined ? BAR_DEPTH : CARD_CONTENT_DEPTH;
    const boxes = inventoryLayout(width, height);
    const desktop = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
    const entry = inventory.selected === undefined ? undefined : inventory.slots[inventory.selected];
    button.setVisible(place !== undefined);
    buttonIcon.setVisible(place !== undefined).clear();
    if (place !== undefined) {
      button.setPosition(place.x, place.y).setDisplaySize(2 * place.radius, 2 * place.radius).setInteractive()
        .setDepth(onCard ? CARD_CONTENT_DEPTH : BAR_DEPTH);
      buttonIcon.setPosition(place.x, place.y).setScale((1.4 * place.radius) / 80).setDepth(onCard ? CARD_CONTENT_DEPTH : BAR_DEPTH);
      if (entry === undefined) drawBag(buttonIcon);
      else if (isFood(entry.item)) drawFoodIcon(buttonIcon, entry.item);
      else drawObject(buttonIcon, entry.item);
    } else {
      button.disableInteractive();
    }
    cover.setVisible(onCard).setPosition(width / 2, height / 2).setSize(width, height);
    card.setVisible(onCard);
    close.setVisible(onCard);
    closeMark.setVisible(onCard).clear();
    if (onCard) {
      const { card: cardBox, close: closeBox } = panel;
      cover.setInteractive();
      card.setPosition(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2).setSize(cardBox.width, cardBox.height).setInteractive();
      close.setPosition(closeBox.x + closeBox.width / 2, closeBox.y + closeBox.height / 2).setSize(closeBox.width, closeBox.height).setInteractive();
      closeMark.setPosition(closeBox.x + closeBox.width / 2, closeBox.y + closeBox.height / 2)
        .lineStyle(3, CARD_RIM).lineBetween(-9, -9, 9, 9).lineBetween(-9, 9, 9, -9);
    } else {
      cover.disableInteractive();
      card.disableInteractive();
      close.disableInteractive();
    }
    slots.forEach((slotView, index) => {
      const { hit, icon } = slotView;
      const box = boxes[index];
      const visible = slotsShown && box !== undefined;
      hit.setVisible(visible).setDepth(contentDepth);
      icon.setVisible(visible).setDepth(contentDepth);
      if (desktop && slotView.number === undefined) {
        slotView.number = scene.add.text(0, 0, String(index + 1), { fontFamily: 'sans-serif', fontSize: '12px', color: '#000000', backgroundColor: '#ffffff' }).setOrigin(0.5, 0);
      }
      slotView.number?.setVisible(visible && desktop).setDepth(contentDepth);
      if (visible) hit.setInteractive(); else hit.disableInteractive();
      if (box === undefined) return;
      slotView.number?.setPosition(box.x + box.width / 2, box.y + box.height + 2);
      hit.setPosition(box.x + box.width / 2, box.y + box.height / 2).setSize(box.width, box.height)
        .setStrokeStyle(inventory.selected === index ? 4 : 2, inventory.selected === index ? 0x2467a8 : 0x000000);
      icon.clear().setPosition(box.x + box.width / 2, box.y + box.height / 2).setScale(box.width / 80);
      const item = inventory.slots[index];
      if (item === undefined) {
        icon.lineStyle(2, 0x777777).lineBetween(-10, 0, 10, 0);
      } else if (isFood(item.item)) {
        drawFoodIcon(icon, item.item);
      } else {
        drawObject(icon, item.item);
      }
    });
    const dish = DISHES.find((kind) => kind === entry?.item);
    const name = entry === undefined ? texts.inventory.empty : dish === undefined ? texts.inventory.items[entry.item as ItemPart] : texts.mcdonalds.dishes[dish];
    const top = boxes[0]?.y ?? height;
    caption.setText(`${texts.inventory.title} · ${name}${entry?.item === 'waterBottle' ? ` · ${texts.inventory.remainingSips}: ${entry.remainingSips}` : ''}`)
      .setVisible(slotsShown).setDepth(contentDepth);
    if (onCard) {
      const left = panel.card.x + CARD_PADDING;
      const right = panel.close.x - 4;
      caption.setOrigin(0.5, 0.5).setPosition((left + right) / 2, panel.card.y + CARD_TOP_ROW / 2);
      fitTextLines(caption, 16, Math.max(1, right - left), CARD_TOP_ROW - 8);
    } else {
      caption.setWordWrapWidth(null).setOrigin(0.5, 1).setPosition(width / 2, top - 5);
      fitTextWidth(caption, 16, Math.max(1, Math.min(CAPTION_ROOM, width - 16)));
    }
    action = view.action;
    const actionVisible = action !== undefined && width > 0 && height > 0 && !onCard;
    const actionX = view.actionX ?? width / 2;
    const actionY = view.actionY ?? top - 48;
    const actionWidth = Math.min(view.actionWidth ?? 160, width - 16);
    actionHit.setVisible(actionVisible).setPosition(actionX, actionY).setSize(actionWidth, 44).setStrokeStyle(2, 0x000000);
    actionText.setVisible(actionVisible).setText(action?.label ?? '').setPosition(actionX, actionY);
    fitTextWidth(actionText, 18, Math.min((view.actionWidth ?? 160) - 16, width - 32));
    if (actionVisible) actionHit.setInteractive(); else actionHit.disableInteractive();
    const hintVisible = slotsShown && entry !== undefined && width > 0 && height > 0;
    if (!hintVisible) {
      hint?.setVisible(false);
      return;
    }
    hint ??= scene.add.text(0, 0, '', { fontFamily: 'sans-serif', color: '#172334', backgroundColor: 'rgba(255,255,255,0.9)', align: 'center' }).setOrigin(0.5, 1);
    hint.setVisible(true).setDepth(contentDepth).setText(texts.inventory.freeHandsHint);
    if (onCard) {
      const firstSlot = panel.slots[0];
      const hintWidth = panel.card.width - 2 * CARD_PADDING;
      hint.setWordWrapWidth(hintWidth, true);
      fitTextWidth(hint, 12, hintWidth);
      hint.setOrigin(0.5, 0).setPosition(panel.card.x + panel.card.width / 2, (firstSlot?.y ?? panel.card.y) + (firstSlot?.height ?? 0) + KEY_ROW + 2);
      return;
    }
    hint.setWordWrapWidth(null);
    const captionX = width / 2;
    const maxHintWidth = Math.max(1, Math.min(300, width - 16));
    fitTextWidth(hint, 12, maxHintWidth);
    const captionHeight = Number.isFinite(caption.displayHeight) ? caption.displayHeight : 20;
    const hintHeight = Number.isFinite(hint.displayHeight) ? hint.displayHeight : 16;
    const hintWidth = Number.isFinite(hint.displayWidth) ? hint.displayWidth : maxHintWidth;
    const firstBox = boxes[0];
    const numberReserve = desktop ? 16 : 0;
    const belowSlots = firstBox !== undefined && firstBox.y + firstBox.height + numberReserve + 4 + hintHeight <= height - 4;
    let originY = belowSlots ? 0 : 1;
    let hintY = belowSlots ? firstBox.y + firstBox.height + numberReserve + 4 : top - 5 - captionHeight - 4;
    const hintTop = originY === 0 ? hintY : hintY - hintHeight;
    const hintBottom = originY === 0 ? hintY + hintHeight : hintY;
    const overlapsAction = actionVisible
      && Math.abs(captionX - actionX) < (hintWidth + actionWidth) / 2
      && hintTop < actionY + 22
      && hintBottom > actionY - 22;
    if (overlapsAction) {
      originY = 1;
      hintY = actionY - 22 - 4;
    }
    hint.setOrigin(0.5, originY).setPosition(captionX, hintY);
  };
  return {
    get cardOpen() { return isCardOpen; },
    show: (inventory, view) => {
      shown = { inventory, view };
      draw(inventory, view);
    },
    targets: () => [...slots.map(({ hit }) => hit), actionHit, button, card].filter((hit) => hit.visible).map((hit) => ({
      x: hit.x, y: hit.y, radius: Math.hypot(hit.displayWidth, hit.displayHeight) / 2,
    })),
  };
}

// a long translation first wraps onto a second line and only then gets a smaller font
function fitTextLines(text: Phaser.GameObjects.Text, fontSize: number, maxWidth: number, maxHeight: number): void {
  text.setWordWrapWidth(maxWidth, true);
  for (let size = fontSize; size >= 1; size -= 1) {
    text.setFontSize(`${size}px`);
    if (text.width <= maxWidth && text.height <= maxHeight) return;
  }
}

function drawBag(icon: Phaser.GameObjects.Graphics): void {
  icon.lineStyle(5, 0x5b3a1e).lineBetween(-11, -14, -11, -26).lineBetween(-11, -26, 11, -26).lineBetween(11, -26, 11, -14)
    .fillStyle(0xc98a4b).fillRoundedRect(-26, -14, 52, 42, 9).lineStyle(3, 0x5b3a1e).strokeRoundedRect(-26, -14, 52, 42, 9)
    .lineBetween(-26, 2, 26, 2).fillStyle(0x5b3a1e).fillCircle(0, 8, 4);
}

export function drawObject(icon: Phaser.GameObjects.Graphics, item: Exclude<InventoryItem, Food>): void {
  icon.fillStyle(0xe4edf6).lineStyle(3, 0x244666);
  switch (item) {
    case 'plate': icon.fillCircle(0, 0, 25).strokeCircle(0, 0, 25).strokeCircle(0, 0, 16); break;
    case 'mug': icon.fillRect(-19, -22, 32, 42).strokeRect(-19, -22, 32, 42).strokeCircle(19, -4, 12); break;
    case 'pasta': icon.fillStyle(0xf5cf54).fillRoundedRect(-20, -26, 40, 52, 4).strokeRect(-20, -26, 40, 52); break;
    case 'soap': icon.fillStyle(0xf3bace).fillRoundedRect(-26, -15, 52, 30, 9).strokeRoundedRect(-26, -15, 52, 30, 9); break;
    case 'shampoo': icon.fillStyle(0x70c89c).fillRoundedRect(-17, -22, 34, 48, 8).fillStyle(0x244666).fillRect(-12, -29, 24, 8); break;
    case 'towel': icon.fillStyle(0xf4dda3).fillRect(-25, -25, 50, 50).strokeRect(-25, -25, 50, 50).lineBetween(-25, 15, 25, 15); break;
    case 'phone': icon.fillStyle(0x243c53).fillRoundedRect(-17, -28, 34, 56, 7).fillStyle(0xa9dced).fillRect(-13, -20, 26, 36).fillStyle(0xdceaf0).fillCircle(0, 23, 3); break;
    case 'toothbrush':
      icon.fillStyle(0x58bfcb).fillRoundedRect(-28, 0, 56, 10, 5).strokeRoundedRect(-28, 0, 56, 10, 5);
      for (const x of [-23, -17, -11, -5]) icon.lineStyle(4, 0x244666).lineBetween(x, 0, x, -14).lineStyle(2, 0xffffff).lineBetween(x, -2, x, -13);
      break;
    case 'waterBottle': icon.fillStyle(0xc5eafa).fillRoundedRect(-16, -18, 32, 44, 8).strokeRoundedRect(-16, -18, 32, 44, 8).fillStyle(0x267fc1).fillRect(-11, -28, 22, 10).fillRect(-16, 4, 32, 18).fillStyle(0xffffff).fillRect(-16, -2, 32, 12); break;
  }
}
