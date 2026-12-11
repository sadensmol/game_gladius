import type * as Phaser from 'phaser';

import type { Sound } from './assets';
import type { GameSettings } from './game-settings';
import type { RoomName } from './scenes/training';

export const GAME_AUDIO_KEY: string = 'game-audio';

export const BACKGROUND_MUSIC: Sound = { key: '', url: '' };

export const LOCATION_SOUNDS: Readonly<Record<RoomName, Sound>> = {
  bedroom: { key: '', url: '' },
  hall: { key: '', url: '' },
  kitchen: { key: '', url: '' },
  toilet: { key: '', url: '' },
  mcdonalds: { key: '', url: '' },
  corridor: { key: '', url: '' },
  lift: { key: '', url: '' },
  ground: { key: '', url: '' },
  street: { key: '', url: '' },
  varketili: { key: '', url: '' },
  firstTrain: { key: '', url: '' },
  stationSquare: { key: '', url: '' },
  passage: { key: '', url: '' },
  stationSquare2: { key: '', url: '' },
  secondTrain: { key: '', url: '' },
  technicalUniversity: { key: '', url: '' },
  universityStreet: { key: '', url: '' },
  clubStreet: { key: '', url: '' },
  club: { key: '', url: '' },
};

export class GameAudio {
  constructor(_game: Pick<Phaser.Game, 'sound' | 'cache'>) {}

  applySettings(_settings: GameSettings): void {}

  enterRoom(_room: RoomName): void {}

  leaveRoom(): void {}

  playEffect(_sound: Sound): void {}

  destroy(): void {}
}
