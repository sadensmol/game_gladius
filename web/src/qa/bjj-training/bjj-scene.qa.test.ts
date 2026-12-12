import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Language } from '../../language';
import { buttonLayout } from '../../scenes/training';
import { clockAt } from '../club-entrance/clock-at';
import { boxOf, FakeGame, IPAD_LANDSCAPE, IPAD_PORTRAIT, type Shown } from '../club-entrance/fake-game';

const audio = vi.hoisted(() => ({
  starts: [] as string[],
  stopped: [] as string[],
  globalStops: [] as string[],
  background: new Set<string>(),
  voices: [] as { key: string; isPlaying: boolean; finish: () => void; stop: () => void }[],
}));

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Scene: class {
    constructor() {
      let manager: object;
      let sound: object;
      Object.defineProperty(this, 'scene', {
        get: () => manager,
        set: (value: { start: (key: string) => void }) => {
          value.start = (key) => { audio.starts.push(key); };
          manager = value;
        },
      });
      Object.defineProperty(this, 'sound', {
        get: () => sound,
        set: (value: { add: (key: string, config?: { loop?: boolean }) => { play: () => boolean } }) => {
          const add = value.add;
          const handles = new Map<string, ReturnType<typeof add>>();
          const managed = new Set<ReturnType<typeof add>>();
          const create = (key: string, config?: { loop?: boolean }) => {
            const handle = add(key, config);
            const play = handle.play;
            const listeners: (() => void)[] = [];
            const destroyed: (() => void)[] = [];
            const voice = {
              key,
              isPlaying: false,
              isPaused: false,
              pendingRemove: false,
              finish: () => {
                if (voice.isPlaying && !config?.loop) {
                  voice.isPlaying = false;
                  for (const listener of listeners.splice(0)) listener();
                }
              },
              stop: () => { voice.isPlaying = false; audio.stopped.push(key); },
            };
            audio.voices.push(voice);
            Object.defineProperty(handle, 'isPlaying', { get: () => voice.isPlaying });
            Object.defineProperty(handle, 'isPaused', { get: () => voice.isPaused });
            Object.defineProperty(handle, 'pendingRemove', { get: () => voice.pendingRemove });
            handles.set(key, handle);
            managed.add(handle);
            return Object.assign(handle, {
              play: () => { voice.isPlaying = true; return play(); },
              stop: voice.stop,
              pause: () => { if (voice.isPlaying) { voice.isPlaying = false; voice.isPaused = true; } return handle; },
              resume: () => { if (voice.isPaused) { voice.isPaused = false; voice.isPlaying = true; } return handle; },
              destroy: () => {
                if (voice.pendingRemove) return;
                voice.stop(); voice.isPaused = false; voice.pendingRemove = true;
                for (const listener of destroyed.splice(0)) listener();
                listeners.length = 0;
              },
              once: (event: string, listener: () => void) => {
                if (event === 'complete') listeners.push(listener);
                if (event === 'destroy') destroyed.push(listener);
                return handle;
              },
              on: (event: string, listener: () => void) => { if (event === 'complete') listeners.push(listener); return handle; },
            });
          };
          Object.assign(value, {
            add: create,
            remove: (handle: ReturnType<typeof add> & { destroy: () => void }) => { if (!managed.delete(handle)) return false; handle.destroy(); return true; },
            play: (key: string) => create(key).play(),
            get: (key: string) => handles.get(key),
            stopByKey: (key: string) => {
              audio.stopped.push(key);
              audio.background.delete(key);
              for (const voice of audio.voices.filter((voice) => voice.key === key)) voice.isPlaying = false;
            },
            ...Object.fromEntries(['stopAll', 'removeAll', 'destroy'].map((method) => [method, () => {
              audio.globalStops.push(method);
              audio.background.clear();
            }])),
          });
          sound = value;
        },
      });
    }
  },
}));

const SCRIPTS: Readonly<Record<Language, RegExp>> = { ka: /[ა-ჰ]/u, ru: /[А-Яа-яЁё]/u, uk: /[А-Яа-яІіЇїЄєҐґ]/u, en: /[A-Za-z]/u };
const MOVES = [/frame/i, /hip[ -]escape/i, /technical[ -]stand[ -]up/i, /^bridge$/i, /hip[ -]switch/i] as const;
const BACKGROUND = ['qa-location-music', 'qa-location-sound'] as const;
const PREPARATION_TIMEOUT_MS = 120_000;

function inClub(language: Language = 'en', hasSounds = true, late = false): FakeGame {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? language : null, setItem: () => undefined });
  return new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true, late }, {
    clock: clockAt('tuesday', late ? 11 : 9), hasSounds, player: { age: 30 },
  });
}

function commands(game: FakeGame): readonly Shown[] {
  const objects = game.shown();
  return objects.filter((text) => {
    if (text.kind !== 'text' || text.text.trim() === '') return false;
    const { left, top, width, height } = boxOf(text);
    const x = left + width / 2;
    const y = top + height / 2;
    return objects.some((target) => {
      if (!target.interactive || !target.listeners.some(({ event }) => event === 'pointerdown')) return false;
      if (target.kind === 'circle') return Math.hypot(x - target.x, y - target.y) <= target.displayWidth / 2;
      const box = boxOf(target);
      return x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;
    });
  });
}

function until(game: FakeGame, reached: () => boolean, options: { readonly finishSpeech?: boolean; readonly timeoutMs?: number } = {}): void {
  const { finishSpeech = true, timeoutMs = 15_000 } = options;
  for (let elapsedMs = 0; elapsedMs < timeoutMs && !reached(); elapsedMs += 100) {
    if (finishSpeech) for (const voice of [...audio.voices]) voice.finish();
    game.run(100);
  }
  expect(reached(), 'the requested business state must become observable').toBe(true);
}

function tap(game: FakeGame, pattern: RegExp): void {
  const text = commands(game).find(({ text }) => pattern.test(text));
  assert(text !== undefined, `a command matching ${pattern} must be available`);
  const { left, top, width, height } = boxOf(text);
  game.tap({ x: left + width / 2, y: top + height / 2 });
}

function start(game: FakeGame): void {
  until(game, () => commands(game).some(({ text }) => /practice/i.test(text)), { timeoutMs: PREPARATION_TIMEOUT_MS });
  tap(game, /practice/i);
}

function answers(game: FakeGame): boolean {
  return MOVES.every((move) => commands(game).some(({ text }) => move.test(text)));
}

function progress(game: FakeGame, count: number): boolean {
  return game.texts().some((text) => new RegExp(`\\b${count}\\s*(?:/|of)\\s*3\\b`).test(text));
}

beforeEach(() => {
  audio.starts.length = 0;
  audio.stopped.length = 0;
  audio.globalStops.length = 0;
  audio.voices.length = 0;
  audio.background.clear();
  for (const key of BACKGROUND) audio.background.add(key);
});

afterEach(() => { vi.unstubAllGlobals(); });

describe('BJJ scene lifecycle', () => {
  it('selects distinct lesson commands and speech for each saved locale after preparation', () => {
    const labels: string[] = [];
    const lessonSounds: string[] = [];
    for (const language of ['en', 'ka', 'ru', 'uk'] as const) {
      const game = inClub(language);
      expect(commands(game)).toHaveLength(0);
      until(game, () => commands(game).length === 1, { timeoutMs: PREPARATION_TIMEOUT_MS });
      const command = commands(game)[0];
      assert(command !== undefined);
      expect(command.text).toMatch(SCRIPTS[language]);
      labels.push(command.text);
      const before = new Set(game.texts());
      const soundCount = game.sounds.length;
      tap(game, new RegExp(command.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      until(game, () => game.sounds.length > soundCount && game.texts().some((text) => !before.has(text)));
      expect(game.texts().filter((text) => !before.has(text)).join(' ')).toMatch(SCRIPTS[language]);
      const cue = game.sounds[soundCount];
      assert(cue !== undefined);
      lessonSounds.push(cue);
    }
    expect(new Set(labels).size).toBe(4);
    expect(new Set(lessonSounds).size).toBe(4);
  });

  it('waits for all late push-ups and still offers a usable lesson without audio', () => {
    const game = inClub('en', false, true);
    game.run(3_000);
    expect(commands(game).some(({ text }) => /practice/i.test(text))).toBe(false);
    for (let count = 0; count < 99; count += 1) { game.tapPushUp(); game.run(20); }
    game.run(3_000);
    expect(commands(game).some(({ text }) => /practice/i.test(text))).toBe(false);
    game.tapPushUp();
    start(game);
    until(game, () => answers(game));
    tap(game, /frame/i);
    until(game, () => progress(game, 1) && answers(game));
    expect(game.sounds).toEqual([]);
    expect(game.texts().some((text) => /repeat|watch|move|turn/i.test(text))).toBe(true);
  });

  it('preserves elapsed demonstration time and accepted answers across orientation changes', () => {
    const game = inClub('en', false);
    start(game);
    game.run(1_800);
    game.resize(IPAD_PORTRAIT);
    game.run(3_600);
    expect(answers(game)).toBe(true);
    tap(game, /frame/i);
    until(game, () => progress(game, 1) && answers(game));
    game.resize(IPAD_LANDSCAPE);
    expect(progress(game, 1)).toBe(true);
    tap(game, /hip[ -]escape/i);
    until(game, () => progress(game, 2) && answers(game));
  });

  it('retains an accepted answer through a zero-sized resize interruption', () => {
    const game = inClub('en', false);
    start(game);
    until(game, () => answers(game));
    tap(game, /frame/i);
    until(game, () => progress(game, 1) && answers(game));
    game.resize({ width: 0, height: 0 });
    game.run(100);
    game.resize(IPAD_PORTRAIT);
    expect(progress(game, 1)).toBe(true);
    tap(game, /hip[ -]escape/i);
    until(game, () => progress(game, 2) && answers(game));
  });

  it('keeps the current lesson when the existing settings boundary opens', () => {
    const game = inClub('en', false);
    start(game);
    until(game, () => answers(game));
    tap(game, /frame/i);
    until(game, () => progress(game, 1) && answers(game));
    game.tap(buttonLayout(game.window.width, game.window.height).settings);
    game.run(100);
    expect(audio.starts, 'Phaser scene.start shuts down the current lesson').toEqual([]);
    expect(game.opened).toEqual([]);
    expect(progress(game, 1)).toBe(true);
    expect(audio.globalStops).toEqual([]);
    expect([...audio.background]).toEqual(BACKGROUND);
  });

  it('replays and closes with fresh progress while stopping only lesson-owned speech', () => {
    const game = inClub();
    until(game, () => commands(game).some(({ text }) => /practice/i.test(text)), { timeoutMs: PREPARATION_TIMEOUT_MS });
    const soundCount = game.sounds.length;
    tap(game, /practice/i);
    until(game, () => game.sounds.length > soundCount && commands(game).some(({ text }) => /watch again/i.test(text)), { finishSpeech: false });
    const firstCue = game.sounds[soundCount];
    assert(firstCue !== undefined);
    tap(game, /watch again/i);
    until(game, () => audio.stopped.includes(firstCue), { finishSpeech: false });
    expect(audio.stopped).toContain(firstCue);
    until(game, () => answers(game));
    tap(game, /frame/i);
    until(game, () => progress(game, 1) && answers(game));
    tap(game, /^close$/i);
    until(game, () => commands(game).some(({ text }) => /practice/i.test(text)));
    expect(audio.globalStops).toEqual([]);
    expect([...audio.background]).toEqual(BACKGROUND);
    start(game);
    until(game, () => answers(game));
    tap(game, /frame/i);
    until(game, () => progress(game, 1) && answers(game));
    expect(progress(game, 2)).toBe(false);
  });
});
