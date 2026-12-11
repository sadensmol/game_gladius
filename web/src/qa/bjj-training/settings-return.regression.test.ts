import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { type Character, CHARACTER_REGISTRY_KEY } from '../../character';
import { CHARACTER_SETUP_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout, TrainingScene } from '../../scenes/training';
import { clockAt } from '../club-entrance/clock-at';
import { boxOf, FakeGame, type Shown } from '../club-entrance/fake-game';
import { FakeMeeting, meetIn } from '../together/fake-meeting';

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
            if (event === 'resume') runtime.resume = listener;
            return on(event, listener);
          };
          events = value;
        },
      });
    }
  },
}));

function control(game: FakeGame, words: string): Shown | undefined {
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

function tap(game: FakeGame, words: string): void {
  const hit = control(game, words);
  assert(hit !== undefined, `the ${words} command must accept input`);
  game.tap({ x: hit.x, y: hit.y });
}

function until(game: FakeGame, reached: () => boolean): void {
  for (let ms = 0; ms < 120_000 && !reached(); ms += 100) game.run(100);
  expect(reached(), 'the complete requested state must be reached').toBe(true);
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('existing character-settings return', () => {
  it('announces multiplayer departure on lesson pause and shares only the changed appearance on resume (TECH-129 merge privacy)', () => {
    const meeting = new FakeMeeting();
    meetIn(meeting);
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
    const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { clock: clockAt('tuesday', 9), hasSounds: false, player: { age: 30 } });
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const launch = vi.fn();
    scene.scene.launch = launch;
    scene.scene.pause = vi.fn();
    until(game, () => control(game, 'Practice') !== undefined);
    tap(game, 'Practice');
    game.run(1_800);
    expect(meeting.sent.at(-1)).toEqual({
      place: 'club',
      character: { x: expect.any(Number), pose: 'stand', gender: 'girl', age: 30, kimono: 'white' },
    });

    game.tap(buttonLayout(game.window.width, game.window.height).settings);
    expect(launch).toHaveBeenLastCalledWith(CHARACTER_SETUP_SCENE_KEY, { resumeTraining: true });
    expect(meeting.aways, 'pause must announce departure without relying on scene shutdown').toBe(1);

    const changed: Character = {
      gender: 'boy', name: 'Private Player', petName: 'Private Pet', age: 50, belt: 'grey-white', floor: 4,
      kimono: 'black', pet: 'cat', homeStop: 'isani',
    };
    const get = scene.registry.get.bind(scene.registry);
    vi.spyOn(scene.registry, 'get').mockImplementation((key) => key === CHARACTER_REGISTRY_KEY ? changed : get(key));
    assert(runtime.resume !== undefined);
    runtime.resume();
    expect(meeting.sent.at(-1), 'resume must publish the new appearance without names, home, pet, floor, or belt').toEqual({
      place: 'club',
      character: { x: expect.any(Number), pose: 'stand', gender: 'boy', age: 50, kimono: 'black' },
    });
    expect(meeting.aways).toBe(1);
  });

  it('preserves demonstration time and answers when the club resumes with a changed character', () => {
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
    const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { clock: clockAt('tuesday', 9), hasSounds: false, player: { age: 30 } });
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const launch = vi.fn();
    const pause = vi.fn();
    const replace = vi.fn();
    scene.scene.launch = launch;
    scene.scene.pause = pause;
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
});
