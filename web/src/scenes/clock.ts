import * as Phaser from 'phaser';

import type { GameClock } from '../game-clock';
import type { Language } from '../language';
import { CLOCK_SCENE_KEY } from './scene-keys';

export function clockText(_clock: GameClock, _language: Language): string {
  return '';
}

export class ClockScene extends Phaser.Scene {
  constructor() {
    super(CLOCK_SCENE_KEY);
  }

  create(): void {}

  override update(_time: number, _delta: number): void {}
}
