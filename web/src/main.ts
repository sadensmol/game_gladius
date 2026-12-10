import * as Phaser from 'phaser';

import { allowSoundInSilentMode } from './audio';
import { loadLanguage } from './language';
import { CharacterSetupScene } from './scenes/character-setup';
import { TitleScene } from './scenes/title';
import { TrainingScene } from './scenes/training';
import { showPageLanguage } from './texts';

showPageLanguage(loadLanguage());
// the role must be set before the game creates its audio
allowSoundInSilentMode(navigator);

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#ffffff',
  scale: { mode: Phaser.Scale.RESIZE },
  // one finger for each button of the training screen
  input: { activePointers: 4 },
  // the name fields are HTML inputs, so a phone opens its keyboard for them
  dom: { createContainer: true },
  scene: [TitleScene, CharacterSetupScene, TrainingScene],
});
