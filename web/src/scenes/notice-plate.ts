import type * as Phaser from 'phaser';

import { type Notice, NOTICE_MS, onNotice } from '../notices';
import { fitTextWidth } from '../texts';
import { noticePlace } from './notice-place';

export type NoticePlate = { readonly passTime: (ms: number) => void; readonly layOut: (width: number, height: number) => void };

const PADDING = { x: 12, y: 6 };
const TEXT_STYLE = { fontFamily: 'sans-serif', fontStyle: 'bold', color: '#000000', backgroundColor: '#ffd84d', align: 'center', padding: PADDING };

// shows each notice of the game over the scene
export function addNoticePlate(scene: Phaser.Scene, wordsOf: (notice: Notice) => string): NoticePlate {
  let plate: Phaser.GameObjects.Text | undefined;
  let leftMs = 0;

  const layOut = (width: number, height: number): void => {
    if (plate === undefined) {
      return;
    }
    const { x, y, fontSize, maxWidth } = noticePlace(width, height);
    plate.setPosition(x, y).setWordWrapWidth(Math.max(0, maxWidth - 2 * PADDING.x));
    fitTextWidth(plate, fontSize, maxWidth);
  };
  onNotice((notice) => {
    if (notice === undefined) {
      leftMs = 0;
      plate?.setVisible(false);
      return;
    }
    leftMs = NOTICE_MS;
    plate ??= scene.add.text(0, 0, '', TEXT_STYLE).setOrigin(0.5, 0);
    plate.setText(wordsOf(notice)).setVisible(true);
    layOut(scene.scale.width, scene.scale.height);
  });
  return {
    passTime: (ms) => {
      leftMs -= ms;
      if (leftMs <= 0) {
        plate?.setVisible(false);
      }
    },
    layOut,
  };
}
