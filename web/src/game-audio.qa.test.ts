import type * as Phaser from 'phaser';
import { describe, expect, it } from 'vitest';

import { KNOCK } from './assets';
import { BACKGROUND_MUSIC, GameAudio, LOCATION_SOUNDS } from './game-audio';
import type { RoomName } from './scenes/training';

const ROOMS: readonly RoomName[] = [
  'bedroom', 'hall', 'kitchen', 'toilet', 'corridor', 'lift', 'ground', 'street', 'varketili',
  'firstTrain', 'stationSquare', 'passage', 'stationSquare2', 'secondTrain', 'technicalUniversity',
  'universityStreet', 'clubStreet', 'mcdonalds', 'club',
];
const ALL_ROOMS: readonly RoomName[] = [
  ...ROOMS,
  'samgori', 'isani', 'aragveli300', 'avlabari', 'libertySquare', 'rustaveli', 'marjanishvili', 'tsereteli',
  'varketiliStreet', 'varketiliSight', 'samgoriStreet', 'samgoriSight', 'isaniStreet', 'isaniSight',
  'aragveli300Street', 'aragveli300Sight', 'avlabariStreet', 'avlabariSight',
  'libertySquareStreet', 'libertySquareSight', 'rustaveliStreet', 'rustaveliSight',
  'marjanishviliStreet', 'marjanishviliSight', 'tsereteliStreet', 'tsereteliSight',
  'stationSquareStreet', 'stationSquareSight', 'firstTrainBack', 'secondTrainBack', 'school98', 'isaniShopping', 'varketiliShop',
];
const BOTH = { musicEnabled: true, sfxEnabled: true };

class Voice {
  isPlaying = false;
  loop = false;
  plays = 0;
  destroyed = false;
  constructor(readonly key: string, private readonly allowed: () => boolean) {}
  play(config?: { loop?: boolean }): boolean {
    expect(this.destroyed, 'a disposed sound cannot play').toBe(false);
    if (!this.allowed()) return false;
    this.isPlaying = true;
    this.loop = config?.loop ?? this.loop;
    this.plays += 1;
    return true;
  }
  stop(): this { this.isPlaying = false; return this; }
  destroy(): void { this.stop(); this.destroyed = true; }
  setLoop(loop: boolean): this { this.loop = loop; return this; }
  setVolume(): this { return this; }
  on(): this { return this; }
  once(): this { return this; }
  off(): this { return this; }
}

function audioRig(): {
  game: Pick<Phaser.Game, 'sound' | 'cache'>;
  voices: Voice[];
  playing: () => Voice[];
  available: Set<string>;
  permit: (allowed: boolean) => void;
} {
  const voices: Voice[] = [];
  const available = new Set([...Object.values(LOCATION_SOUNDS), BACKGROUND_MUSIC, KNOCK].map(({ key }) => key));
  let allowed = true;
  const sound = {
    locked: false,
    add: (key: string, config?: { loop?: boolean }) => {
      expect(available.has(key), `decoded audio ${key}`).toBe(true);
      const voice = new Voice(key, () => allowed);
      voice.loop = config?.loop ?? false;
      voices.push(voice);
      return voice;
    },
    remove: (voice: Voice) => voice.destroy(),
    on: () => sound,
    once: () => sound,
    off: () => sound,
    get mute(): boolean { return false; },
    set mute(_value: boolean) { expect.fail('channel switches must not mute the shared sound manager'); },
    stopAll: () => expect.fail('channel switches must not stop unrelated sounds'),
  };
  return {
    game: { sound, cache: { audio: { exists: (key: string) => available.has(key) } } } as unknown as Pick<Phaser.Game, 'sound' | 'cache'>,
    voices, available, playing: () => voices.filter((voice) => voice.isPlaying),
    permit: (value) => { allowed = value; },
  };
}

describe('TECH-138 game audio', () => {
  it('assigns all nineteen locations their own bundled ambience and a separate music track', () => {
    expect(Object.keys(LOCATION_SOUNDS).sort()).toEqual([...ALL_ROOMS].sort());
    const catalog = [...ALL_ROOMS.map((room) => LOCATION_SOUNDS[room]), BACKGROUND_MUSIC];
    for (const sound of catalog) {
      expect(sound.key, 'nonempty cache key').toMatch(/\S/);
      expect(sound.url, sound.key).toMatch(/\S/);
    }
    expect(new Set(catalog.map(({ key }) => key)).size).toBe(53);
    expect(new Set(catalog.map(({ url }) => url)).size).toBe(53);
  });

  it('plays music alone then ambience and effects alone with immediate independent switches', () => {
    const rig = audioRig();
    const audio = new GameAudio(rig.game);
    audio.applySettings({ musicEnabled: true, sfxEnabled: false });
    audio.enterRoom('kitchen');
    expect(rig.playing().map(({ key }) => key)).toEqual([BACKGROUND_MUSIC.key]);
    audio.playEffect(KNOCK);
    expect(rig.playing().map(({ key }) => key)).toEqual([BACKGROUND_MUSIC.key]);
    audio.applySettings({ musicEnabled: false, sfxEnabled: true });
    expect(rig.playing().map(({ key }) => key)).toEqual([LOCATION_SOUNDS.kitchen.key]);
    audio.playEffect(KNOCK);
    expect(rig.playing().map(({ key }) => key).sort()).toEqual([LOCATION_SOUNDS.kitchen.key, KNOCK.key].sort());
    audio.applySettings({ musicEnabled: true, sfxEnabled: false });
    expect(rig.playing().map(({ key }) => key)).toEqual([BACKGROUND_MUSIC.key]);
  });

  it('keeps one looping music voice through every room and repeated settings visits', () => {
    const rig = audioRig();
    const audio = new GameAudio(rig.game);
    audio.applySettings(BOTH);
    audio.enterRoom('bedroom');
    expect(rig.playing()).toHaveLength(2);
    const music = rig.playing().find(({ key }) => key === BACKGROUND_MUSIC.key);
    expect(music?.loop, 'music loops').toBe(true);
    for (const room of ROOMS) {
      audio.leaveRoom();
      expect(rig.playing()).toEqual([music]);
      audio.enterRoom(room);
      audio.enterRoom(room);
      audio.applySettings(BOTH);
      expect(rig.playing().map(({ key }) => key).sort()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS[room].key].sort());
      expect(rig.playing().every(({ loop }) => loop)).toBe(true);
    }
    expect(rig.voices.filter(({ key }) => key === BACKGROUND_MUSIC.key)).toEqual([music]);
    expect(music?.plays).toBe(1);
    audio.destroy();
    expect(rig.playing()).toEqual([]);
    expect(rig.voices.every(({ destroyed }) => destroyed)).toBe(true);
  });

  it('restores only current ambience after both channels were off without replaying speech', () => {
    const rig = audioRig();
    const audio = new GameAudio(rig.game);
    audio.applySettings({ musicEnabled: false, sfxEnabled: false });
    audio.enterRoom('firstTrain');
    audio.playEffect(KNOCK);
    audio.enterRoom('secondTrain');
    audio.applySettings({ musicEnabled: false, sfxEnabled: true });
    expect(rig.playing().map(({ key }) => key)).toEqual([LOCATION_SOUNDS.secondTrain.key]);
    audio.applySettings(BOTH);
    expect(rig.playing().map(({ key }) => key).sort()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS.secondTrain.key].sort());
    expect(rig.voices.filter(({ key }) => key === KNOCK.key)).toEqual([]);
  });

  it('continues with healthy audio when a location sound is missing from the cache', () => {
    const rig = audioRig();
    rig.available.delete(LOCATION_SOUNDS.bedroom.key);
    const audio = new GameAudio(rig.game);
    expect(() => { audio.applySettings(BOTH); audio.enterRoom('bedroom'); audio.leaveRoom(); }).not.toThrow();
    rig.available.add(BACKGROUND_MUSIC.key);
    rig.available.add(LOCATION_SOUNDS.hall.key);
    audio.enterRoom('hall');
    expect(rig.playing().map(({ key }) => key).sort()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS.hall.key].sort());
  });

  it('recovers after playback refusal without queuing effects from the old location', () => {
    const rig = audioRig();
    rig.permit(false);
    const audio = new GameAudio(rig.game);
    expect(() => { audio.applySettings(BOTH); audio.enterRoom('bedroom'); audio.playEffect(KNOCK); audio.leaveRoom(); }).not.toThrow();
    rig.permit(true);
    audio.enterRoom('club');
    expect(rig.playing().map(({ key }) => key).sort()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS.club.key].sort());
    expect(rig.playing().some(({ key }) => key === KNOCK.key)).toBe(false);
  });
});
