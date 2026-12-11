import type * as Phaser from 'phaser';

import type { Sound } from './assets';
import bedroomUrl from './assets/sounds/location-bedroom.wav';
import hallUrl from './assets/sounds/location-hall.wav';
import kitchenUrl from './assets/sounds/location-kitchen.wav';
import toiletUrl from './assets/sounds/location-toilet.wav';
import mcdonaldsUrl from './assets/sounds/location-mcdonalds.wav';
import corridorUrl from './assets/sounds/location-corridor.wav';
import liftUrl from './assets/sounds/location-lift.wav';
import groundUrl from './assets/sounds/location-ground.wav';
import streetUrl from './assets/sounds/location-street.wav';
import varketiliUrl from './assets/sounds/location-varketili.wav';
import firstTrainUrl from './assets/sounds/location-firstTrain.wav';
import stationSquareUrl from './assets/sounds/location-stationSquare.wav';
import passageUrl from './assets/sounds/location-passage.wav';
import stationSquare2Url from './assets/sounds/location-stationSquare2.wav';
import secondTrainUrl from './assets/sounds/location-secondTrain.wav';
import technicalUniversityUrl from './assets/sounds/location-technicalUniversity.wav';
import universityStreetUrl from './assets/sounds/location-universityStreet.wav';
import clubStreetUrl from './assets/sounds/location-clubStreet.wav';
import clubUrl from './assets/sounds/location-club.wav';
import musicUrl from './assets/sounds/background-music.wav';
import { wakeAudio } from './audio';
import { type GameSettings, loadGameSettings } from './game-settings';
import type { RoomName } from './scenes/training';

export const GAME_AUDIO_KEY: string = 'game-audio';

export const BACKGROUND_MUSIC: Sound = { key: 'background-music', url: musicUrl };

export const LOCATION_SOUNDS: Readonly<Record<RoomName, Sound>> = {
  bedroom: { key: 'location-bedroom', url: bedroomUrl },
  hall: { key: 'location-hall', url: hallUrl },
  kitchen: { key: 'location-kitchen', url: kitchenUrl },
  toilet: { key: 'location-toilet', url: toiletUrl },
  mcdonalds: { key: 'location-mcdonalds', url: mcdonaldsUrl },
  corridor: { key: 'location-corridor', url: corridorUrl },
  lift: { key: 'location-lift', url: liftUrl },
  ground: { key: 'location-ground', url: groundUrl },
  street: { key: 'location-street', url: streetUrl },
  varketili: { key: 'location-varketili', url: varketiliUrl },
  firstTrain: { key: 'location-firstTrain', url: firstTrainUrl },
  stationSquare: { key: 'location-stationSquare', url: stationSquareUrl },
  passage: { key: 'location-passage', url: passageUrl },
  stationSquare2: { key: 'location-stationSquare2', url: stationSquare2Url },
  secondTrain: { key: 'location-secondTrain', url: secondTrainUrl },
  technicalUniversity: { key: 'location-technicalUniversity', url: technicalUniversityUrl },
  universityStreet: { key: 'location-universityStreet', url: universityStreetUrl },
  clubStreet: { key: 'location-clubStreet', url: clubStreetUrl },
  club: { key: 'location-club', url: clubUrl },
};

export class GameAudio {
  private settings = loadGameSettings();
  private room: RoomName | undefined;
  private started = false;
  private destroyed = false;
  private music: Phaser.Sound.BaseSound | undefined;
  private ambience: Phaser.Sound.BaseSound | undefined;
  private readonly effects = new Set<Phaser.Sound.BaseSound>();

  constructor(private readonly game: Pick<Phaser.Game, 'sound' | 'cache'>) {
    this.sync = this.sync.bind(this);
    game.sound.on('unlocked', this.sync);
    if ('context' in game.sound) {
      wakeAudio(game.sound.context, document, game.sound.unlock.bind(game.sound));
    }
  }

  applySettings(settings: GameSettings): void {
    this.settings = settings;
    if (!settings.musicEnabled && this.music !== undefined) {
      this.game.sound.remove(this.music);
      this.music = undefined;
    }
    if (!settings.sfxEnabled) {
      if (this.ambience !== undefined) {
        this.game.sound.remove(this.ambience);
        this.ambience = undefined;
      }
      for (const effect of this.effects) {
        this.game.sound.remove(effect);
      }
      this.effects.clear();
    }
    this.sync();
  }

  enterRoom(room: RoomName): void {
    if (room !== this.room) {
      this.leaveRoom();
    }
    this.room = room;
    this.started = true;
    this.sync();
  }

  pauseRoom(): void {
    this.room = undefined;
    if (this.ambience !== undefined) {
      this.game.sound.remove(this.ambience);
      this.ambience = undefined;
    }
    for (const effect of this.effects) {
      if (effect.isPlaying === true) {
        effect.pause();
      }
    }
  }

  resumeRoom(room: RoomName): void {
    this.room = room;
    this.started = true;
    for (const effect of this.effects) {
      if (effect.isPaused === true && !effect.pendingRemove) {
        effect.resume();
      }
    }
    this.sync();
  }

  leaveRoom(): void {
    this.room = undefined;
    if (this.ambience !== undefined) {
      this.game.sound.remove(this.ambience);
      this.ambience = undefined;
    }
    for (const effect of this.effects) {
      this.game.sound.remove(effect);
    }
    this.effects.clear();
  }

  playEffect(sound: Sound): void {
    if (!this.settings.sfxEnabled || this.destroyed) {
      return;
    }
    const effect = this.play(sound, { loop: false, volume: 1 });
    if (effect !== undefined) {
      this.effects.add(effect);
      effect.once('complete', () => {
        this.effects.delete(effect);
        this.game.sound.remove(effect);
      });
    }
  }

  playSpeech(sound: Sound): Phaser.Sound.BaseSound | undefined {
    if (!this.settings.sfxEnabled || this.destroyed) {
      return undefined;
    }
    const voice = this.play(sound, { loop: false, volume: 1 });
    if (voice !== undefined) {
      this.effects.add(voice);
      voice.once('complete', () => {
        this.effects.delete(voice);
        this.game.sound.remove(voice);
      });
      voice.once('destroy', () => this.effects.delete(voice));
    }
    return voice;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.game.sound.off('unlocked', this.sync);
    for (const voice of [this.music, this.ambience, ...this.effects]) {
      voice?.destroy();
    }
    this.room = undefined;
    this.music = undefined;
    this.ambience = undefined;
    this.effects.clear();
  }

  private sync(): void {
    if (this.destroyed) {
      return;
    }
    if (this.started && this.settings.musicEnabled && this.music === undefined) {
      this.music = this.play(BACKGROUND_MUSIC, { loop: true, volume: 0.3 });
    }
    if (this.room !== undefined && this.settings.sfxEnabled && this.ambience === undefined) {
      this.ambience = this.play(LOCATION_SOUNDS[this.room], { loop: true, volume: 0.45 });
    }
  }

  private play(sound: Sound, config: Phaser.Types.Sound.SoundConfig): Phaser.Sound.BaseSound | undefined {
    if (!this.game.cache.audio.exists(sound.key)) {
      return undefined;
    }
    if ('context' in this.game.sound) {
      wakeAudio(this.game.sound.context, document, this.game.sound.unlock.bind(this.game.sound));
    }
    if (this.game.sound.locked) {
      return undefined;
    }
    let voice: Phaser.Sound.BaseSound | undefined;
    try {
      voice = this.game.sound.add(sound.key, config);
      if (voice.play(config)) {
        return voice;
      }
    } catch (error) {
      console.warn(`cannot play sound ${sound.key}`, error);
    }
    if (voice !== undefined) {
      this.game.sound.remove(voice);
    }
    return undefined;
  }
}
