import * as Phaser from 'phaser';

import { loadLanguage } from './language';
import { CharacterSetupScene } from './scenes/character-setup';
import { TitleScene } from './scenes/title';
import { TrainingScene } from './scenes/training';
import { showPageLanguage } from './texts';

showPageLanguage(loadLanguage());

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#ffffff',
  scale: { mode: Phaser.Scale.RESIZE },
  // the name fields are HTML inputs, so a phone opens its keyboard for them
  dom: { createContainer: true },
  scene: [TitleScene, CharacterSetupScene, TrainingScene],
});
