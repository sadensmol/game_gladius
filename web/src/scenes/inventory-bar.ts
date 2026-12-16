import type { Box } from './room-geometry';
import type * as Phaser from 'phaser';
import type { Inventory, InventoryItem, InventorySlot } from '../inventory';
import { DISHES } from '../mcdonalds-order';
import { fitTextWidth, type Texts } from '../texts';
import { type Food, isFood } from './eating';
import { drawFoodIcon } from './food-icons';
import type { ItemPart } from './storage';
import type { ButtonPlace } from './button-place';
import { clockStripHeight } from './clock-place';

export function inventoryLayout(width: number, height: number): readonly Box[] {
  if (width <= 0 || height <= 0) return [];
  const side = Math.max(44, Math.min(56, width / 10));
  return [0, 1, 2, 3].map((slot) => ({
    x: width / 2 - (4 * side + 18) / 2 + slot * (side + 6),
    y: width < 600 ? Math.min(height - 132, Math.max(clockStripHeight(width, height), height * 0.15) + 80) : height - 80,
    width: side, height: side,
  }));
}

export type ContextualItemAction = { readonly label: string; readonly use: () => void };

export function addInventoryBar(scene: Phaser.Scene, texts: Texts, select: (slot: InventorySlot) => void): {
  readonly show: (inventory: Inventory, view: { readonly slotsVisible: boolean; readonly raiseBy?: number; readonly actionX?: number; readonly actionY?: number; readonly actionWidth?: number; readonly action?: ContextualItemAction }) => void;
  readonly targets: () => readonly ButtonPlace[];
} {
  const slots = ([0, 1, 2, 3] as const).map((slot) => ({
    hit: scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.9).setDepth(1).setInteractive().on('pointerdown', () => select(slot)),
    icon: scene.add.graphics().setDepth(1),
    number: undefined as Phaser.GameObjects.Text | undefined,
  }));
  const caption = scene.add.text(0, 0, '', { fontFamily: 'sans-serif', color: '#000000', backgroundColor: '#ffffff' }).setOrigin(0.5, 1).setDepth(1);
  const actionHit = scene.add.rectangle(0, 0, 1, 1, 0xffffff, 0.95).setDepth(2).setVisible(false);
  const actionText = scene.add.text(0, 0, '', { fontFamily: 'sans-serif', color: '#000000' }).setOrigin(0.5).setDepth(2).setVisible(false);
  let action: ContextualItemAction | undefined;
  actionHit.on('pointerdown', () => action?.use());
  return {
    show: (inventory, view) => {
      const { width, height } = scene.scale;
      const boxes = inventoryLayout(width, height).map((box) => ({ ...box, y: box.y - (view.raiseBy ?? 0) }));
      const desktop = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches && !(typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
      slots.forEach((slotView, index) => {
        const { hit, icon } = slotView;
        const box = boxes[index];
        const visible = view.slotsVisible && box !== undefined;
        hit.setVisible(visible);
        icon.setVisible(visible);
        if (desktop && slotView.number === undefined) {
          slotView.number = scene.add.text(0, 0, String(index + 1), { fontFamily: 'sans-serif', fontSize: '12px', color: '#000000', backgroundColor: '#ffffff' }).setOrigin(0.5, 0).setDepth(1);
        }
        slotView.number?.setVisible(visible && desktop);
        if (visible) hit.setInteractive(); else hit.disableInteractive();
        if (box === undefined) return;
        slotView.number?.setPosition(box.x + box.width / 2, box.y + box.height + 2);
        hit.setPosition(box.x + box.width / 2, box.y + box.height / 2).setSize(box.width, box.height)
          .setStrokeStyle(inventory.selected === index ? 4 : 2, inventory.selected === index ? 0x2467a8 : 0x000000);
        icon.clear().setPosition(box.x + box.width / 2, box.y + box.height / 2).setScale(box.width / 80);
        const entry = inventory.slots[index];
        if (entry === undefined) {
          icon.lineStyle(2, 0x777777).lineBetween(-10, 0, 10, 0);
        } else if (isFood(entry.item)) {
          drawFoodIcon(icon, entry.item);
        } else {
          drawObject(icon, entry.item);
        }
      });
      const entry = inventory.selected === undefined ? undefined : inventory.slots[inventory.selected];
      const dish = DISHES.find((kind) => kind === entry?.item);
      const name = entry === undefined ? texts.inventory.empty : dish === undefined ? texts.inventory.items[entry.item as ItemPart] : texts.mcdonalds.dishes[dish];
      const top = boxes[0]?.y ?? height;
      caption.setText(`${texts.inventory.title} · ${name}${entry?.item === 'waterBottle' ? ` · ${texts.inventory.remainingSips}: ${entry.remainingSips}` : ''}`).setPosition(width / 2, top - 5).setVisible(view.slotsVisible);
      fitTextWidth(caption, 16, Math.min(280, width - 16));
      action = view.action;
      const actionVisible = action !== undefined && width > 0 && height > 0;
      actionHit.setVisible(actionVisible).setPosition(view.actionX ?? width / 2, view.actionY ?? top - 48).setSize(Math.min(view.actionWidth ?? 160, width - 16), 44).setStrokeStyle(2, 0x000000);
      actionText.setVisible(actionVisible).setText(action?.label ?? '').setPosition(view.actionX ?? width / 2, view.actionY ?? top - 48);
      fitTextWidth(actionText, 18, Math.min((view.actionWidth ?? 160) - 16, width - 32));
      if (actionVisible) actionHit.setInteractive(); else actionHit.disableInteractive();
    },
    targets: () => [...slots.map(({ hit }) => hit), actionHit].filter((hit) => hit.visible).map((hit) => ({
      x: hit.x, y: hit.y, radius: Math.hypot(hit.displayWidth, hit.displayHeight) / 2,
    })),
  };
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
