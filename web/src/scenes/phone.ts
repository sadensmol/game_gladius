import type * as Phaser from 'phaser';

import type { BjjMove } from '../bjj-training';
import type { Texts } from '../texts';
import type { Box } from './room-geometry';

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
  return {
    panel: { x: 0, y: 0, width: 0, height: 0 },
    title: { x: 0, y: 0, width: 0, height: 0 },
    picture: { x: 0, y: 0, width: 0, height: 0 },
    caption: { x: 0, y: 0, width: 0, height: 0 },
    next: { x: 0, y: 0, width: 0, height: 0 },
    close: { x: 0, y: 0, width: 0, height: 0 },
  };
}

export function addPhone(scene: Phaser.Scene, texts: Texts, uses: PhoneUses): PhoneView {
  return {
    show: () => undefined,
    destroy: () => undefined,
  };
}
