import * as Phaser from 'phaser';

import { fetchVersion } from '../version';

export class TitleScene extends Phaser.Scene {
  constructor() {
    super('title');
  }

  create(): void {
    const { width, height } = this.scale;
    this.add
      .text(width / 2, height / 2 - 40, 'GLADIUS', { fontFamily: 'sans-serif', fontSize: '64px', color: '#f5f5f5' })
      .setOrigin(0.5);
    this.add
      .text(width / 2, height / 2 + 20, 'BJJ training and teaching', { fontFamily: 'sans-serif', fontSize: '24px', color: '#9aa4b2' })
      .setOrigin(0.5);
    const versionText = this.add
      .text(width - 12, height - 12, '', { fontFamily: 'monospace', fontSize: '12px', color: '#5c6370' })
      .setOrigin(1, 1);
    void fetchVersion(fetch).then((version) => versionText.setText(version));
  }
}
