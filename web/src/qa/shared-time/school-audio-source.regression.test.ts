import EventEmitter from 'eventemitter3';
import type * as Phaser from 'phaser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BJJ_SPEECH, TRAINER_HELLO } from '../../assets';
import { BACKGROUND_MUSIC, GAME_AUDIO_KEY, GameAudio } from '../../game-audio';
import { GAME_CLOCK_KEY, GameClock } from '../../game-clock';
import { startSchoolVisit } from '../../scenes/school';

const PLAYER = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' } as const;
const SHARED = { epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: 800_000 } as const;

class Voice extends EventEmitter {
  isPlaying = false;
  isPaused = false;
  pendingRemove = false;
  elapsedMs = 0;
  constructor(readonly key: string) { super(); }
  readonly play = vi.fn(() => {
    if (this.pendingRemove) return false;
    this.elapsedMs = 0;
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
  advance(ms: number): void { if (this.isPlaying) this.elapsedMs += ms; }
  destroy(): void {
    if (this.pendingRemove) return;
    this.pendingRemove = true;
    this.isPlaying = false;
    this.isPaused = false;
    this.emit('destroy');
    this.removeAllListeners();
  }
}

function drawing(): object {
  const node: object = new Proxy({ width: 100, displayWidth: 100 }, {
    get: (target, key) => key in target ? Reflect.get(target, key) : () => node,
  });
  return node;
}

const cleanup: (() => void)[] = [];
function school() {
  const voices: Voice[] = [];
  const sound = Object.assign(new EventEmitter(), {
    locked: false,
    add: (key: string) => { const voice = new Voice(key); voices.push(voice); return voice; },
    remove: (voice: Voice) => { voice.destroy(); return true; },
  });
  const clock = new GameClock();
  clock.run(1_143_000);
  expect(clock.totalMs()).toBe(861_000);
  const audio = new GameAudio({ sound, cache: { audio: { exists: () => true } } } as unknown as Pick<Phaser.Game, 'sound' | 'cache'>);
  audio.applySettings({ musicEnabled: true, sfxEnabled: true });
  audio.enterRoom('school98');
  const registry = new Map<string, unknown>([[GAME_CLOCK_KEY, clock], [GAME_AUDIO_KEY, audio]]);
  const scene = {
    scale: { width: 1280, height: 720 }, registry,
    add: { text: drawing, rectangle: drawing, graphics: drawing, image: drawing },
  } as unknown as Phaser.Scene;
  const lesson = startSchoolVisit(scene, { language: 'en', player: () => PLAYER, onStart: () => undefined });
  cleanup.push(() => { lesson.destroy(); audio.destroy(); });
  lesson.begin();
  const voice = voices.find(({ key }) => key === BJJ_SPEECH.en.watch.key) ?? expect.fail('school begins its actual Watch narration');
  const music = voices.find(({ key }) => key === BACKGROUND_MUSIC.key) ?? expect.fail('game owns continuous music');
  lesson.passTime(450);
  voice.advance(450);
  expect(lesson.state).toMatchObject({ phase: 'demonstrating', elapsedMs: 450 });
  expect(voice.play).toHaveBeenCalledOnce();
  return { clock, audio, lesson, voice, voices, music };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance'] });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
});
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('school narration pause ownership across clock sources', () => {
  it('resumes the same school narration and ordinary trainer speech after normal settings return', () => {
    const { clock, audio, lesson, voice, voices, music } = school();
    const trainer = audio.playSpeech(TRAINER_HELLO.en);
    expect(trainer).toBeDefined();
    clock.setPaused(true);
    lesson.pause();
    audio.pauseRoom();
    lesson.passTime(1_000);
    voice.advance(1_000);
    clock.run(3_000);
    expect(lesson.state).toMatchObject({ phase: 'demonstrating', elapsedMs: 450 });
    expect(voice.elapsedMs).toBe(450);
    expect(trainer?.isPaused).toBe(true);
    expect(clock.totalMs()).toBe(861_000);
    clock.setPaused(false);
    audio.resumeRoom('school98');
    lesson.resume();
    lesson.passTime(250);
    voice.advance(250);
    expect(lesson.state).toMatchObject({ phase: 'demonstrating', elapsedMs: 700 });
    expect(voice.elapsedMs).toBe(700);
    expect(voice.isPlaying).toBe(true);
    expect(voice.resume).toHaveBeenCalledOnce();
    expect(voice.play).toHaveBeenCalledOnce();
    expect(voices.filter(({ key }) => key === BJJ_SPEECH.en.watch.key)).toEqual([voice]);
    expect(trainer?.isPlaying).toBe(true);
    expect(music.isPlaying).toBe(true);
    expect(music.play).toHaveBeenCalledOnce();
  });

  it('keeps source-suspended narration paused on room wake and resumes the same voice and progress only at reopening', () => {
    const { clock, audio, lesson, voice, voices, music } = school();
    clock.setPaused(true);
    lesson.pause();
    audio.pauseRoom();
    clock.applySession(SHARED);
    expect(clock.worldTime()).toEqual({ totalMs: 800_000, elapsedMs: 381_000, mode: 'shared' });
    clock.setPaused(false);
    audio.resumeRoom('school98');
    lesson.resume();
    expect.soft(voice.isPaused, 'room wake must not override the school opening guard').toBe(true);
    expect.soft(voice.isPlaying, 'closed school narration must remain silent').toBe(false);
    expect.soft(voice.resume, 'only reopening may resume the lesson-owned handle').not.toHaveBeenCalled();
    lesson.passTime(1_000);
    voice.advance(1_000);
    vi.advanceTimersByTime(3_000);
    expect(lesson.state).toMatchObject({ phase: 'demonstrating', elapsedMs: 450 });
    expect.soft(voice.elapsedMs, 'narration must retain the same progress as the frozen demonstration').toBe(450);
    expect(clock.worldTime()).toEqual({ totalMs: 801_000, elapsedMs: 382_000, mode: 'shared' });
    expect(music.isPlaying).toBe(true);
    vi.advanceTimersByTime(177_000);
    clock.applySession({ ...SHARED, sequence: 2, gameTimeMs: 860_000 });
    lesson.passTime(0);
    expect(lesson.state).toMatchObject({ phase: 'demonstrating', elapsedMs: 450 });
    expect(voice.isPlaying).toBe(true);
    expect(voice.isPaused).toBe(false);
    expect(voice.resume).toHaveBeenCalledOnce();
    lesson.passTime(250);
    voice.advance(250);
    expect(lesson.state).toMatchObject({ phase: 'demonstrating', elapsedMs: 700 });
    expect.soft(voice.elapsedMs, 'reopening continues the retained narration instead of replaying or skipping it').toBe(700);
    expect(voice.play).toHaveBeenCalledOnce();
    expect(voices.filter(({ key }) => key === BJJ_SPEECH.en.watch.key)).toEqual([voice]);
    expect(music.play).toHaveBeenCalledOnce();
  });
});
