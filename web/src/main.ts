import * as Phaser from 'phaser';

import { allowSoundInSilentMode, wakeAudio } from './audio';
import { GAME_AUDIO_KEY, GameAudio } from './game-audio';
import { loadLanguage } from './language';
import { GAME_CLOCK_KEY, GameClock } from './game-clock';
import { SCENE_GAMEPLAY_KEY, type SceneGameplay } from './meet/gameplay';
import { MEETING_KEY, serverMeeting } from './meet/meeting';
import { CharacterSetupScene } from './scenes/character-setup';
import { ClockScene } from './scenes/clock';
import { GameSettingsScene } from './scenes/game-settings';
import { CLOCK_SCENE_KEY } from './scenes/scene-keys';
import { TitleScene } from './scenes/title';
import { TrainingScene } from './scenes/training';
import { showPageLanguage } from './texts';

showPageLanguage(loadLanguage());
// the role must be set before the game creates its audio
allowSoundInSilentMode(navigator);
const clock = new GameClock();
const meeting = serverMeeting(clock);

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#ffffff',
  scale: { mode: Phaser.Scale.RESIZE },
  // one finger for each button of the training screen
  input: { activePointers: 4 },
  // the name fields are HTML inputs, so a phone opens its keyboard for them
  dom: { createContainer: true },
  scene: [TitleScene, CharacterSetupScene, TrainingScene, GameSettingsScene],
  callbacks: {
    preBoot: (game) => {
      game.registry.set(GAME_CLOCK_KEY, clock);
      game.registry.set(MEETING_KEY, meeting);
      game.registry.set(SCENE_GAMEPLAY_KEY, { kind: 'managed', session: meeting } satisfies SceneGameplay);
      game.events.once('destroy', () => meeting.destroy());
      if (game.sound && 'context' in game.sound) {
        const recovery = wakeAudio(game.sound.context, document, game.sound.unlock.bind(game.sound));
        game.events.off('boot', game.sound.unlock, game.sound);
        game.events.once('boot', recovery.unlock);
        game.events.once('destroy', () => {
          game.events.off('boot', recovery.unlock);
          recovery.cancel();
        });
      }
    },
    // a scene added after the screens lies over them
    postBoot: (game) => {
      const audio = new GameAudio(game);
      game.registry.set(GAME_AUDIO_KEY, audio);
      game.events.once('destroy', () => audio.destroy());
      game.scene.add(CLOCK_SCENE_KEY, ClockScene, true);
    },
  },
});
