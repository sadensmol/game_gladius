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
import samgoriUrl from './assets/sounds/location-samgori.wav';
import isaniUrl from './assets/sounds/location-isani.wav';
import aragveli300Url from './assets/sounds/location-aragveli300.wav';
import avlabariUrl from './assets/sounds/location-avlabari.wav';
import libertySquareUrl from './assets/sounds/location-libertySquare.wav';
import rustaveliUrl from './assets/sounds/location-rustaveli.wav';
import marjanishviliUrl from './assets/sounds/location-marjanishvili.wav';
import tsereteliUrl from './assets/sounds/location-tsereteli.wav';
import varketiliStreetUrl from './assets/sounds/location-varketiliStreet.wav';
import varketiliSightUrl from './assets/sounds/location-varketiliSight.wav';
import samgoriStreetUrl from './assets/sounds/location-samgoriStreet.wav';
import samgoriSightUrl from './assets/sounds/location-samgoriSight.wav';
import isaniStreetUrl from './assets/sounds/location-isaniStreet.wav';
import isaniSightUrl from './assets/sounds/location-isaniSight.wav';
import aragveli300StreetUrl from './assets/sounds/location-aragveli300Street.wav';
import aragveli300SightUrl from './assets/sounds/location-aragveli300Sight.wav';
import avlabariStreetUrl from './assets/sounds/location-avlabariStreet.wav';
import avlabariSightUrl from './assets/sounds/location-avlabariSight.wav';
import libertySquareStreetUrl from './assets/sounds/location-libertySquareStreet.wav';
import libertySquareSightUrl from './assets/sounds/location-libertySquareSight.wav';
import rustaveliStreetUrl from './assets/sounds/location-rustaveliStreet.wav';
import rustaveliSightUrl from './assets/sounds/location-rustaveliSight.wav';
import marjanishviliStreetUrl from './assets/sounds/location-marjanishviliStreet.wav';
import marjanishviliSightUrl from './assets/sounds/location-marjanishviliSight.wav';
import tsereteliStreetUrl from './assets/sounds/location-tsereteliStreet.wav';
import tsereteliSightUrl from './assets/sounds/location-tsereteliSight.wav';
import stationSquareStreetUrl from './assets/sounds/location-stationSquareStreet.wav';
import stationSquareSightUrl from './assets/sounds/location-stationSquareSight.wav';
import firstTrainBackUrl from './assets/sounds/location-firstTrainBack.wav';
import secondTrainBackUrl from './assets/sounds/location-secondTrainBack.wav';
import school98Url from './assets/sounds/location-school98.wav';
import isaniShoppingUrl from './assets/sounds/location-isaniShopping.wav';
import varketiliShopUrl from './assets/sounds/location-varketiliShop.wav';
import { type AudioRecovery, wakeAudio } from './audio';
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
  samgori: { key: 'location-samgori', url: samgoriUrl },
  isani: { key: 'location-isani', url: isaniUrl },
  aragveli300: { key: 'location-aragveli300', url: aragveli300Url },
  avlabari: { key: 'location-avlabari', url: avlabariUrl },
  libertySquare: { key: 'location-libertySquare', url: libertySquareUrl },
  rustaveli: { key: 'location-rustaveli', url: rustaveliUrl },
  marjanishvili: { key: 'location-marjanishvili', url: marjanishviliUrl },
  tsereteli: { key: 'location-tsereteli', url: tsereteliUrl },
  varketiliStreet: { key: 'location-varketiliStreet', url: varketiliStreetUrl },
  varketiliSight: { key: 'location-varketiliSight', url: varketiliSightUrl },
  samgoriStreet: { key: 'location-samgoriStreet', url: samgoriStreetUrl },
  samgoriSight: { key: 'location-samgoriSight', url: samgoriSightUrl },
  isaniStreet: { key: 'location-isaniStreet', url: isaniStreetUrl },
  isaniSight: { key: 'location-isaniSight', url: isaniSightUrl },
  aragveli300Street: { key: 'location-aragveli300Street', url: aragveli300StreetUrl },
  aragveli300Sight: { key: 'location-aragveli300Sight', url: aragveli300SightUrl },
  avlabariStreet: { key: 'location-avlabariStreet', url: avlabariStreetUrl },
  avlabariSight: { key: 'location-avlabariSight', url: avlabariSightUrl },
  libertySquareStreet: { key: 'location-libertySquareStreet', url: libertySquareStreetUrl },
  libertySquareSight: { key: 'location-libertySquareSight', url: libertySquareSightUrl },
  rustaveliStreet: { key: 'location-rustaveliStreet', url: rustaveliStreetUrl },
  rustaveliSight: { key: 'location-rustaveliSight', url: rustaveliSightUrl },
  marjanishviliStreet: { key: 'location-marjanishviliStreet', url: marjanishviliStreetUrl },
  marjanishviliSight: { key: 'location-marjanishviliSight', url: marjanishviliSightUrl },
  tsereteliStreet: { key: 'location-tsereteliStreet', url: tsereteliStreetUrl },
  tsereteliSight: { key: 'location-tsereteliSight', url: tsereteliSightUrl },
  stationSquareStreet: { key: 'location-stationSquareStreet', url: stationSquareStreetUrl },
  stationSquareSight: { key: 'location-stationSquareSight', url: stationSquareSightUrl },
  firstTrainBack: { key: 'location-firstTrainBack', url: firstTrainBackUrl },
  secondTrainBack: { key: 'location-secondTrainBack', url: secondTrainBackUrl },
  school98: { key: 'location-school98', url: school98Url },
  isaniShopping: { key: 'location-isaniShopping', url: isaniShoppingUrl },
  varketiliShop: { key: 'location-varketiliShop', url: varketiliShopUrl },
};

export class GameAudio {
  private settings = loadGameSettings();
  private room: RoomName | undefined;
  private started = false;
  private destroyed = false;
  private music: Phaser.Sound.BaseSound | undefined;
  private ambience: Phaser.Sound.BaseSound | undefined;
  private readonly effects = new Set<Phaser.Sound.BaseSound>();
  private readonly ownerPaused = new Set<Phaser.Sound.BaseSound>();
  private recovery: AudioRecovery | undefined;

  constructor(private readonly game: Pick<Phaser.Game, 'sound' | 'cache'>) {
    this.sync = this.sync.bind(this);
    game.sound.on('unlocked', this.sync);
    if ('context' in game.sound) {
      this.recovery = wakeAudio(game.sound.context, document, game.sound.unlock.bind(game.sound));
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
      this.ownerPaused.clear();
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
      if (!this.ownerPaused.has(effect) && effect.isPaused === true && !effect.pendingRemove) {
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
    this.ownerPaused.clear();
  }

  pauseSpeech(voice: Phaser.Sound.BaseSound): void {
    if (this.destroyed || !this.effects.has(voice) || voice.pendingRemove) return;
    this.ownerPaused.add(voice);
    if (voice.isPlaying === true) voice.pause();
  }

  resumeSpeech(voice: Phaser.Sound.BaseSound): void {
    this.ownerPaused.delete(voice);
    if (this.destroyed || this.room === undefined || !this.settings.sfxEnabled || !this.effects.has(voice) || voice.pendingRemove) return;
    if (voice.isPaused === true) voice.resume();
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
        this.ownerPaused.delete(voice);
        this.game.sound.remove(voice);
      });
      voice.once('destroy', () => { this.effects.delete(voice); this.ownerPaused.delete(voice); });
    }
    return voice;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.recovery?.cancel();
    this.recovery = undefined;
    this.game.sound.off('unlocked', this.sync);
    for (const voice of [this.music, this.ambience, ...this.effects]) {
      voice?.destroy();
    }
    this.room = undefined;
    this.music = undefined;
    this.ambience = undefined;
    this.effects.clear();
    this.ownerPaused.clear();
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
      this.recovery = wakeAudio(this.game.sound.context, document, this.game.sound.unlock.bind(this.game.sound));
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
