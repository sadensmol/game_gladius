import * as Phaser from 'phaser';

import { FIGHTER, LOGO } from '../assets';
import { fetchVersion } from '../version';

const LOGO_TOP = 40;
const LOGO_SIZE = 340;
const FIGHTER_TOP = 525;
const FIGHTER_SIZE = 180;

export class TitleScene extends Phaser.Scene {
  constructor() {
    super('title');
  }

  preload(): void {
    this.load.image(LOGO.key, LOGO.url);
    // rasterised at twice its shown size, so it stays sharp when the canvas scales up to fit the window
    this.load.svg(FIGHTER.key, FIGHTER.url, { width: 2 * FIGHTER_SIZE, height: 2 * FIGHTER_SIZE });
  }

  create(): void {
    const { width, height } = this.scale;
    const logoBottom = LOGO_TOP + LOGO_SIZE;
    this.add.image(width / 2, LOGO_TOP + LOGO_SIZE / 2, LOGO.key).setDisplaySize(LOGO_SIZE, LOGO_SIZE);
    this.add
      .text(width / 2, logoBottom + 60, 'GLADIUS', { fontFamily: 'sans-serif', fontSize: '64px', color: '#f5f5f5' })
      .setOrigin(0.5);
    this.add
      .text(width / 2, logoBottom + 120, 'BJJ training and teaching', { fontFamily: 'sans-serif', fontSize: '24px', color: '#9aa4b2' })
      .setOrigin(0.5);
    this.add.image(width / 2, FIGHTER_TOP + FIGHTER_SIZE / 2, FIGHTER.key).setDisplaySize(FIGHTER_SIZE, FIGHTER_SIZE);
    const versionText = this.add
      .text(width - 12, height - 12, '', { fontFamily: 'monospace', fontSize: '12px', color: '#5c6370' })
      .setOrigin(1, 1);
    void fetchVersion(fetch).then((version) => versionText.setText(version));
  }
}
