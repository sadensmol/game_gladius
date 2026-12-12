import EventEmitter from 'eventemitter3';
import type * as Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TRAINER_START } from './assets';
import { BACKGROUND_MUSIC, GameAudio, LOCATION_SOUNDS } from './game-audio';

const BOTH = { musicEnabled: true, sfxEnabled: true };

class Voice extends EventEmitter {
  isPlaying = false;
  isPaused = false;
  pendingRemove = false;
  plays = 0;
  constructor(readonly key: string) { super(); }
  play(): boolean { this.isPlaying = true; this.plays += 1; return true; }
  pause(): void { this.isPaused = this.isPlaying; this.isPlaying = false; }
  resume(): void { this.isPlaying = this.isPaused; this.isPaused = false; }
  destroy(): void {
    if (this.pendingRemove) return;
    this.pendingRemove = true;
    this.isPlaying = false;
    this.isPaused = false;
    this.emit('destroy');
    this.removeAllListeners();
  }
}

function audioRig() {
  vi.stubGlobal('localStorage', { getItem: () => null });
  const voices: Voice[] = [];
  const remove = vi.fn((voice: Voice) => voice.destroy());
  const sound = Object.assign(new EventEmitter(), {
    locked: false,
    add: (key: string) => { const voice = new Voice(key); voices.push(voice); return voice; },
    remove,
  });
  const game = { sound, cache: { audio: { exists: () => true } } } as unknown as Pick<Phaser.Game, 'sound' | 'cache'>;
  const audio = new GameAudio(game);
  audio.applySettings(BOTH);
  audio.enterRoom('club');
  return { audio, voices, remove, playing: () => voices.filter((voice) => voice.isPlaying).map((voice) => voice.key).sort() };
}

afterEach(() => vi.unstubAllGlobals());

describe('owned speech across settings', () => {
  it('pauses owned speech without interrupting music and resumes the same voice without replay', () => {
    const rig = audioRig();
    const speech = rig.audio.playSpeech(TRAINER_START.en);
    expect(speech).toBeDefined();
    rig.audio.pauseRoom();
    expect(speech?.isPaused).toBe(true);
    expect(rig.playing()).toEqual([BACKGROUND_MUSIC.key]);
    rig.audio.resumeRoom('club');
    expect(rig.playing()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS.club.key, TRAINER_START.en.key].sort());
    expect(rig.voices.filter(({ key }) => key === TRAINER_START.en.key)).toHaveLength(1);
    expect(rig.voices.find(({ key }) => key === TRAINER_START.en.key)?.plays).toBe(1);
  });

  it('does not replay paused speech after sound effects were disabled in settings', () => {
    const rig = audioRig();
    const speech = rig.audio.playSpeech(TRAINER_START.en);
    rig.audio.pauseRoom();
    rig.audio.applySettings({ musicEnabled: true, sfxEnabled: false });
    expect(speech?.pendingRemove).toBe(true);
    rig.audio.applySettings(BOTH);
    rig.audio.resumeRoom('club');
    expect(rig.playing()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS.club.key].sort());
    expect(rig.voices.filter(({ key }) => key === TRAINER_START.en.key)).toHaveLength(1);
  });

  it('releases a speech handle destroyed by its lesson owner without another manager removal', () => {
    const rig = audioRig();
    const speech = rig.audio.playSpeech(TRAINER_START.en);
    expect(speech).toBeDefined();
    speech?.destroy();
    rig.audio.applySettings({ musicEnabled: true, sfxEnabled: false });
    rig.audio.leaveRoom();
    rig.audio.destroy();
    expect(rig.remove.mock.calls.filter(([voice]) => voice.key === TRAINER_START.en.key)).toHaveLength(0);
    expect(rig.playing()).toEqual([]);
  });
});
