import * as Phaser from 'phaser';

import { TitleScene } from './scenes/title';
import { TrainingScene } from './scenes/training';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#ffffff',
  scale: { mode: Phaser.Scale.RESIZE },
  scene: [TitleScene, TrainingScene],
});
