import EventEmitter from 'eventemitter3';
import type * as Phaser from 'phaser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BJJ_SPEECH, TRAINER_HELLO } from '../../assets';
import { BACKGROUND_MUSIC, GameAudio } from '../../game-audio';

const ENABLED = { musicEnabled: true, sfxEnabled: true };

class Voice extends EventEmitter {
  isPlaying = false;
  isPaused = false;
  pendingRemove = false;
  constructor(readonly key: string) { super(); }
  readonly play = vi.fn(() => {
    if (this.pendingRemove) return false;
    this.isPlaying = true;
    this.isPaused = false;
    return true;
  });
  pause(): boolean {
    if (!this.isPlaying || this.pendingRemove) return false;
    this.isPlaying = false;
    this.isPaused = true;
    return true;
  }
  readonly resume = vi.fn(() => {
    if (!this.isPaused || this.pendingRemove) return false;
    this.isPlaying = true;
    this.isPaused = false;
    return true;
  });
  destroy(): void {
    if (this.pendingRemove) return;
    this.pendingRemove = true;
    this.isPlaying = false;
    this.isPaused = false;
    this.emit('destroy');
    this.removeAllListeners();
  }
}

const controllers: GameAudio[] = [];
function audioRig() {
  const voices: Voice[] = [];
  const sound = Object.assign(new EventEmitter(), {
    locked: false,
    add: (key: string) => { const voice = new Voice(key); voices.push(voice); return voice; },
    remove: (voice: Voice) => { voice.destroy(); return true; },
  });
  const audio = new GameAudio({ sound, cache: { audio: { exists: () => true } } } as unknown as Pick<Phaser.Game, 'sound' | 'cache'>);
  controllers.push(audio);
  audio.applySettings(ENABLED);
  audio.enterRoom('school98');
  const speech = audio.playSpeech(BJJ_SPEECH.en.watch) ?? expect.fail('a decoded lesson cue must play');
  const trainer = audio.playSpeech(TRAINER_HELLO.en) ?? expect.fail('ordinary trainer speech must play');
  const voice = voices.find(({ key }) => key === BJJ_SPEECH.en.watch.key) ?? expect.fail('retain the actual returned cue');
  const music = voices.find(({ key }) => key === BACKGROUND_MUSIC.key) ?? expect.fail('retain the music loop');
  expect(speech).toBe(voice);
  return { audio, speech, trainer, voice, music, voices };
}

beforeEach(() => { vi.stubGlobal('localStorage', { getItem: () => null }); });
afterEach(() => {
  for (const audio of controllers.splice(0)) audio.destroy();
  vi.unstubAllGlobals();
});

describe('per-handle speech pause ownership', () => {
  it.each(['owner-first', 'room-first'] as const)('waits for both pause reasons in %s acquisition and release order', (order) => {
    const { audio, speech, trainer, voice, music, voices } = audioRig();
    if (order === 'owner-first') {
      audio.pauseSpeech(speech);
      audio.pauseRoom();
    } else {
      audio.pauseRoom();
      audio.pauseSpeech(speech);
    }
    expect(voice.isPaused).toBe(true);
    expect(trainer.isPaused).toBe(true);
    if (order === 'owner-first') audio.resumeSpeech(speech);
    else audio.resumeRoom('school98');
    expect(voice.isPlaying, 'one released reason must not advance the retained cue').toBe(false);
    expect(voice.isPaused).toBe(true);
    expect(voice.resume).not.toHaveBeenCalled();
    expect(trainer.isPlaying, 'ordinary speech follows only room ownership').toBe(order === 'room-first');
    if (order === 'owner-first') audio.resumeRoom('school98');
    else audio.resumeSpeech(speech);
    expect(voice.isPlaying).toBe(true);
    expect(voice.isPaused).toBe(false);
    expect(trainer.isPlaying).toBe(true);
    expect(voice.resume).toHaveBeenCalledOnce();
    expect(voice.play).toHaveBeenCalledOnce();
    expect(voices.filter(({ key }) => key === BJJ_SPEECH.en.watch.key)).toEqual([voice]);
    expect(music.isPlaying).toBe(true);
    expect(music.play).toHaveBeenCalledOnce();
  });

  it.each(['sfx-off', 'room-exit', 'game-destroy'] as const)('cannot revive an owner-paused handle after %s', (retirement) => {
    const { audio, speech, voice, voices, music } = audioRig();
    audio.pauseSpeech(speech);
    audio.pauseRoom();
    if (retirement === 'sfx-off') {
      audio.applySettings({ musicEnabled: true, sfxEnabled: false });
      audio.applySettings(ENABLED);
    } else if (retirement === 'room-exit') audio.leaveRoom();
    else audio.destroy();
    expect(voice.pendingRemove).toBe(true);
    audio.resumeSpeech(speech);
    audio.resumeRoom('school98');
    audio.pauseSpeech(speech);
    audio.resumeSpeech(speech);
    expect(voice.isPlaying).toBe(false);
    expect(voice.isPaused).toBe(false);
    expect(voice.resume).not.toHaveBeenCalled();
    expect(voice.play).toHaveBeenCalledOnce();
    expect(voices.filter(({ key }) => key === BJJ_SPEECH.en.watch.key)).toEqual([voice]);
    expect(music.isPlaying).toBe(retirement !== 'game-destroy');
    expect(music.play).toHaveBeenCalledOnce();
  });
});
