import * as Phaser from 'phaser';

import { allowSoundInSilentMode } from './audio';
import { loadLanguage } from './language';
import { GAME_CLOCK_KEY, GameClock } from './game-clock';
import { MEETING_KEY, serverMeeting } from './meet/meeting';
import { CharacterSetupScene } from './scenes/character-setup';
import { ClockScene } from './scenes/clock';
import { CLOCK_SCENE_KEY } from './scenes/scene-keys';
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
  callbacks: {
    preBoot: (game) => {
      const clock = new GameClock();
      game.registry.set(GAME_CLOCK_KEY, clock);
      game.registry.set(MEETING_KEY, serverMeeting(clock));
    },
    // a scene added after the screens lies over them
    postBoot: (game) => {
      game.scene.add(CLOCK_SCENE_KEY, ClockScene, true);
    },
  },
});
