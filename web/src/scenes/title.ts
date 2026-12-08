import * as Phaser from 'phaser';

import { LOGO } from '../assets';
import { fetchVersion } from '../version';

const LOGO_TOP = 40;
const LOGO_SIZE = 340;

export class TitleScene extends Phaser.Scene {
  constructor() {
    super('title');
  }

  preload(): void {
    this.load.image(LOGO.key, LOGO.url);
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
    const versionText = this.add
      .text(width - 12, height - 12, '', { fontFamily: 'monospace', fontSize: '12px', color: '#5c6370' })
      .setOrigin(1, 1);
    void fetchVersion(fetch).then((version) => versionText.setText(version));
  }
}
