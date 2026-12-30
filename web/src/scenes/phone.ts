import type * as Phaser from 'phaser';

import type { BjjMove } from '../bjj-training';
import { BJJ_MOVE_PICTURES } from '../assets';
import { fitTextWidth, type Texts } from '../texts';
import { BUTTON_INSET, BUTTON_RADIUS } from './button-place';
import { metroSignPlace } from './metro-rooms';
import { type Box, roomScale } from './room-geometry';
import { windowOrientation } from './window-orientation';

export type PhoneLayout = {
  readonly panel: Box;
  readonly title: Box;
  readonly picture: Box;
  readonly caption: Box;
  readonly next: Box;
  readonly close: Box;
};

export type PhoneUses = {
  readonly next: () => void;
  readonly close: () => void;
  readonly blocked: () => void;
};

export type PhoneView = {
  readonly show: (move: BjjMove | undefined) => void;
  readonly destroy: () => void;
};

export function phoneLayout(width: number, height: number): PhoneLayout {
  const sign = metroSignPlace(width, height);
  const panel = {
    x: Math.max(0, (width - Math.min(400, width - 24)) / 2),
    y: Math.max(sign.y + sign.fontSize + 12, (BUTTON_INSET + BUTTON_RADIUS) * roomScale(width, height) + 8),
    width: Math.max(0, Math.min(400, width - 24)),
    height: 0,
  };
  panel.height = Math.max(0, Math.min(440, height - panel.y - 12));
  if (windowOrientation(width, height) === 'landscape') {
    return landscapePhoneLayout({ ...panel, x: Math.max(0, (width - Math.min(720, width - 24)) / 2), width: Math.max(0, Math.min(720, width - 24)) });
  }
  const pictureWidth = Math.max(0, Math.min(panel.width - 32, (panel.height - 160) * 240 / 140));
  return {
    panel,
    title: { x: panel.x + 12, y: panel.y + 12, width: Math.max(0, panel.width - 24), height: 28 },
    picture: { x: panel.x + (panel.width - pictureWidth) / 2, y: panel.y + 48, width: pictureWidth, height: pictureWidth * 140 / 240 },
    caption: { x: panel.x + 12, y: panel.y + panel.height - 104, width: Math.max(0, panel.width - 24), height: 40 },
    next: { x: panel.x + 12, y: panel.y + panel.height - 56, width: Math.max(0, (panel.width - 36) / 2), height: 44 },
    close: { x: panel.x + panel.width / 2 + 6, y: panel.y + panel.height - 56, width: Math.max(0, (panel.width - 36) / 2), height: 44 },
  };
}

// the picture on the left, as high as the panel allows; the caption and the buttons on the right
function landscapePhoneLayout(panel: Box): PhoneLayout {
  const pictureHeight = Math.max(0, Math.min(panel.height - 60, (panel.width * 0.6 * 140) / 240));
  const picture = { x: panel.x + 12, y: panel.y + 48, width: (pictureHeight * 240) / 140, height: pictureHeight };
  const sideX = picture.x + picture.width + 12;
  const sideWidth = Math.max(0, panel.x + panel.width - 12 - sideX);
  const buttonWidth = Math.max(0, (sideWidth - 12) / 2);
  const buttonY = panel.y + panel.height - 56;
  return {
    panel,
    title: { x: panel.x + 12, y: panel.y + 12, width: Math.max(0, panel.width - 24), height: 28 },
    picture,
    caption: { x: sideX, y: panel.y + 48, width: sideWidth, height: 40 },
    next: { x: sideX, y: buttonY, width: buttonWidth, height: 44 },
    close: { x: sideX + buttonWidth + 12, y: buttonY, width: buttonWidth, height: 44 },
  };
}

export function addPhone(scene: Phaser.Scene, texts: Texts, uses: PhoneUses): PhoneView {
  const backdrop = scene.add.rectangle(0, 0, 1, 1, 0x172334, 0.35).setDepth(3).setInteractive().on('pointerdown', uses.blocked);
  const panel = scene.add.rectangle(0, 0, 1, 1, 0xffffff).setStrokeStyle(3, 0x243c53).setDepth(4).setInteractive();
  const title = scene.add.text(0, 0, texts.phone.title, { fontFamily: 'sans-serif', color: '#000000' }).setOrigin(0.5).setDepth(5);
  const picture = scene.add.image(0, 0, BJJ_MOVE_PICTURES.frame.key).setDepth(5);
  const caption = scene.add.text(0, 0, '', { fontFamily: 'sans-serif', color: '#000000', align: 'center' }).setOrigin(0.5).setDepth(5);
  const next = scene.add.rectangle(0, 0, 1, 1, 0xe4edf6).setStrokeStyle(2, 0x243c53).setDepth(5).setInteractive().on('pointerdown', uses.next);
  const nextText = scene.add.text(0, 0, texts.phone.next, { fontFamily: 'sans-serif', color: '#000000' }).setOrigin(0.5).setDepth(6);
  const close = scene.add.rectangle(0, 0, 1, 1, 0xe4edf6).setStrokeStyle(2, 0x243c53).setDepth(5).setInteractive().on('pointerdown', uses.close);
  const closeText = scene.add.text(0, 0, texts.bjj.close, { fontFamily: 'sans-serif', color: '#000000' }).setOrigin(0.5).setDepth(6);
  const nodes = [backdrop, panel, title, picture, caption, next, nextText, close, closeText];
  return {
    show: (move) => {
      const { width, height } = scene.scale;
      const layout = phoneLayout(width, height);
      const visible = move !== undefined && width > 0 && height > 0 && layout.panel.height >= 200 && layout.next.width >= 44;
      for (const node of nodes) node.setVisible(visible);
      for (const hit of [backdrop, panel, next, close]) {
        if (visible) hit.setInteractive(); else hit.disableInteractive();
      }
      if (!visible || move === undefined) {
        if (move !== undefined && width > 0 && height > 0) uses.close();
        return;
      }
      backdrop.setPosition(width / 2, (layout.panel.y + height) / 2).setSize(width, height - layout.panel.y);
      for (const [node, box] of [[panel, layout.panel], [next, layout.next], [close, layout.close]] as const) {
        node.setPosition(box.x + box.width / 2, box.y + box.height / 2).setSize(box.width, box.height);
      }
      picture.setTexture(BJJ_MOVE_PICTURES[move].key)
        .setPosition(layout.picture.x + layout.picture.width / 2, layout.picture.y + layout.picture.height / 2)
        .setDisplaySize(layout.picture.width, layout.picture.height);
      caption.setText(texts.bjj.moves[move]);
      for (const [node, box] of [[title, layout.title], [caption, layout.caption], [nextText, layout.next], [closeText, layout.close]] as const) {
        node.setPosition(box.x + box.width / 2, box.y + box.height / 2);
        fitTextWidth(node, 18, Math.max(1, box.width - 12));
      }
    },
    destroy: () => { for (const node of nodes) node.destroy(); },
  };
}
