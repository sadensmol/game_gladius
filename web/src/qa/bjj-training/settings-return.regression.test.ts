import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { type Character, CHARACTER_REGISTRY_KEY } from '../../character';
import { BACKGROUND_MUSIC } from '../../game-audio';
import { BJJ_SPEECH } from '../../assets';
import { CHARACTER_SETUP_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout, TrainingScene } from '../../scenes/training';
import { clockAt } from '../club-entrance/clock-at';
import { boxOf, FakeGame, type Shown } from '../club-entrance/fake-game';
import { comeInWithSettings } from '../club-warm-up/warm-up-game';

const runtime = vi.hoisted(() => ({ scene: undefined as unknown, resume: undefined as (() => void) | undefined }));

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {
    constructor() {
      runtime.scene = this;
      let events: object;
      Object.defineProperty(this, 'events', {
        get: () => events,
        set: (value: { on: (event: string, listener: () => void) => unknown }) => {
          const on = value.on;
          value.on = (event, listener) => {
             if (event === 'wake') runtime.resume = listener;
            return on(event, listener);
          };
          events = value;
        },
      });
    }
  },
}));

function control(game: Pick<FakeGame, 'shown'>, words: string): Shown | undefined {
  const label = game.shown().find((shown) => shown.kind === 'text' && shown.text === words);
  if (label === undefined) return undefined;
  const box = boxOf(label);
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  return game.shown().filter((shown) => {
    if (!shown.interactive || !shown.listeners.some(({ event }) => event === 'pointerdown')) return false;
    const target = boxOf(shown);
    return x >= target.left && x <= target.left + target.width && y >= target.top && y <= target.top + target.height;
  }).at(-1);
}

function tap(game: Pick<FakeGame, 'shown' | 'tap'>, words: string): void {
  const hit = control(game, words);
  assert(hit !== undefined, `the ${words} command must accept input`);
  game.tap({ x: hit.x, y: hit.y });
}

function until(game: Pick<FakeGame, 'run'>, reached: () => boolean): void {
  for (let ms = 0; ms < 120_000 && !reached(); ms += 100) game.run(100);
  expect(reached(), 'the complete requested state must be reached').toBe(true);
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('existing character-settings return', () => {
  it('preserves demonstration time and answers when the club resumes with a changed character', () => {
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
    const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { clock: clockAt('tuesday', 9), hasSounds: false, player: { age: 30 } });
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const launch = vi.fn();
    const pause = vi.fn();
    const replace = vi.fn();
    scene.scene.launch = launch;
    scene.scene.sleep = pause;
    scene.scene.start = replace;
    until(game, () => control(game, 'Practice') !== undefined);
    tap(game, 'Practice');
    game.run(1_800);

    game.tap(buttonLayout(game.window.width, game.window.height).settings);
    expect(launch).toHaveBeenLastCalledWith(CHARACTER_SETUP_SCENE_KEY, { resumeTraining: true });
    expect(pause).toHaveBeenCalledTimes(1);
    game.run(10_000);
    expect(control(game, 'Frame')).toBeUndefined();
    assert(runtime.resume !== undefined);
    runtime.resume();
    game.run(3_500);
    expect(control(game, 'Frame')).toBeUndefined();
    game.run(100);
    expect(control(game, 'Frame')).toBeDefined();

    tap(game, 'Frame');
    until(game, () => game.texts().some((words) => words.includes('1 / 3')) && control(game, 'Hip escape') !== undefined);
    const changed: Character = { gender: 'boy', name: 'Gio', age: 50, belt: 'grey-white', floor: 3, kimono: 'black', pet: 'none' };
    const get = scene.registry.get.bind(scene.registry);
    vi.spyOn(scene.registry, 'get').mockImplementation((key) => key === CHARACTER_REGISTRY_KEY ? changed : get(key));
    game.tap(buttonLayout(game.window.width, game.window.height).settings);
    game.run(10_000);
    tap(game, 'Hip escape');
    expect(game.texts().some((words) => words.includes('1 / 3'))).toBe(true);
    runtime.resume();
    expect(game.texts().some((words) => words.includes('1 / 3'))).toBe(true);
    expect(launch).toHaveBeenCalledTimes(2);
    expect(pause).toHaveBeenCalledTimes(2);
    expect(replace).not.toHaveBeenCalled();

    tap(game, 'Hip escape');
    until(game, () => game.texts().some((words) => words.includes('2 / 3')) && control(game, 'Technical stand-up') !== undefined);
    tap(game, 'Technical stand-up');
    until(game, () => game.texts().some((words) => words.includes('Well done! All three moves are correct!')) && control(game, 'Practice') !== undefined);
    expect(game.texts().some((words) => words.includes('3 / 3'))).toBe(true);
  });

  it.each(['settings', 'gameSettings'] as const)('keeps real demonstration answers movement and owned speech through %s', (entry) => {
    const reference = comeInWithSettings('en');
    const game = comeInWithSettings('en');
    type Club = typeof game;
    const count = (club: Club, value: number) => club.texts().some((words) => words.includes(`${value} / 3`));
    const togetherUntil = (reached: (club: Club) => boolean) => {
      for (let ms = 0; ms < 120_000 && !reached(game); ms += 40) {
        game.run(40); reference.run(40);
        expect(reached(game), 'same active completion frame as uninterrupted control').toBe(reached(reference));
      }
      expect(reached(game)).toBe(true);
      expect(reached(reference)).toBe(true);
    };
    togetherUntil((club) => control(club, 'Practice') !== undefined);
    tap(game, 'Practice'); tap(reference, 'Practice');
    game.run(200); reference.run(200);
    const music = game.voices.find((voice) => voice.key === BACKGROUND_MUSIC.key && voice.isPlaying) ?? expect.fail('missing gameplay music');
    const speech = game.voices.find((voice) => voice.key === BJJ_SPEECH.en.watch.key && voice.isPlaying) ?? expect.fail('missing owned demonstration speech');
    const before = { time: game.clock.totalMs(), remaining: speech.remainingMs };
    game.button(entry);
    expect(speech.isPaused).toBe(true);
    expect(speech.isPlaying).toBe(false);
    game.run(9_000);
    expect(game.clock.totalMs()).toBe(before.time);
    expect(speech.remainingMs).toBe(before.remaining);
    expect(music.isPlaying).toBe(true);
    if (entry === 'settings') game.field(0, 'Lesson Nika');
    game.words(entry === 'settings' ? 'Done' : 'Back');
    expect(game.current()).toBe('training');
    expect(speech.isPlaying).toBe(true);
    expect(speech.resumes).toBe(1);
    expect(speech.plays).toBe(1);
    expect(control(game, 'Frame')).toBeUndefined();
    togetherUntil((club) => count(club, 0) && control(club, 'Frame') !== undefined);
    tap(game, 'Frame'); tap(reference, 'Frame');
    togetherUntil((club) => count(club, 1) && control(club, 'Hip escape') !== undefined);
    game.button(entry);
    game.run(7_000);
    game.words(entry === 'settings' ? 'Done' : 'Back');
    expect(count(game, 1), game.texts().join(' | ')).toBe(true);
    expect(control(game, 'Hip escape')).toBeDefined();
    tap(game, 'Hip escape'); tap(reference, 'Hip escape');
    game.run(200); reference.run(200);
    expect(control(game, 'Technical stand-up')).toBeUndefined();
    expect(count(game, 2), 'the second answer is accepted while its motion remains unfinished').toBe(true);
    const pose = game.bodies().map(({ x, y, displayWidth, displayHeight, angle }) => ({ x, y, displayWidth, displayHeight, angle }));
    const movingTime = game.clock.totalMs();
    game.button(entry);
    game.run(6_000);
    expect(game.clock.totalMs()).toBe(movingTime);
    expect(game.bodies().map(({ x, y, displayWidth, displayHeight, angle }) => ({ x, y, displayWidth, displayHeight, angle }))).toEqual(pose);
    game.words(entry === 'settings' ? 'Done' : 'Back');
    expect(count(game, 2), game.texts().join(' | ')).toBe(true);
    expect(control(game, 'Technical stand-up')).toBeUndefined();
    togetherUntil((club) => count(club, 2) && control(club, 'Technical stand-up') !== undefined);
    tap(game, 'Technical stand-up'); tap(reference, 'Technical stand-up');
    togetherUntil((club) => count(club, 3) && control(club, 'Practice') !== undefined);
    expect(game.texts().some((words) => words.includes('Well done! All three moves are correct!'))).toBe(true);
    expect(game.effects.filter((key) => key === BJJ_SPEECH.en.watch.key)).toHaveLength(1);
    expect(game.effects.filter((key) => key === BJJ_SPEECH.en.success.key)).toHaveLength(1);
    expect(music.plays).toBe(1);
    expect(game.transitions.filter((value) => value === 'sleep:training')).toHaveLength(3);
    expect(game.transitions.filter((value) => value === 'wake:training')).toHaveLength(3);
  });
});
