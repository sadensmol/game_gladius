import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { BOY_GI, STAR, WORN_BELT_GREY_WHITE, WORN_BELT_WHITE } from '../../assets';
import { type Character, CHARACTER_REGISTRY_KEY } from '../../character';
import type { Meeting } from '../../meet/meeting';
import { CHARACTER_SETUP_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout, TrainingScene } from '../../scenes/training';
import { clockAt } from '../club-entrance/clock-at';
import { boxOf, FakeGame, type Shown } from '../club-entrance/fake-game';
import { BOY_PLAYER, FakeMeeting, meetIn, otherHands } from '../together/fake-meeting';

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
    const transport: Meeting = meeting;
    const publish = vi.spyOn(transport, 'here');
    meetIn(transport);
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
    const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { clock: clockAt('tuesday', 9), hasSounds: false, player: { age: 30 } });
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const launch = vi.fn();
    scene.scene.launch = launch;
    scene.scene.pause = vi.fn();
    until(game, () => control(game, 'Practice') !== undefined);
    const presence = meeting.sent.at(-1);
    assert(presence !== undefined);
    meeting.players = [{ ...BOY_PLAYER, x: presence.character.x }];
    game.run(100);
    tap(game, 'Practice');
    game.run(1_800);
    expect(game.pictures(WORN_BELT_WHITE), 'the initial practice belt').toHaveLength(1);
    expect(meeting.sent.at(-1)).toEqual({
      place: 'club',
      character: { x: expect.any(Number), pose: 'stand', gender: 'girl', age: 30, kimono: 'white' },
    });

    game.tap(buttonLayout(game.window.width, game.window.height).settings);
    expect(launch).toHaveBeenLastCalledWith(CHARACTER_SETUP_SCENE_KEY, { resumeTraining: true });
    expect(meeting.aways, 'pause must announce departure without relying on scene shutdown').toBe(1);
    const published = publish.mock.calls.length;
    const lessonBeforePause = game.texts().filter((words) => words.includes('0 / 3') || words.startsWith('2.'));
    expect(lessonBeforePause.length).toBeGreaterThan(0);
    for (const size of [{ width: 820, height: 1180 }, { width: 800, height: 900 }, { width: 1280, height: 720 }]) {
      meeting.comingFives = [BOY_PLAYER.id];
      game.resize(size);
      expect(publish.mock.calls, 'positive-size resize must not re-enter while settings remain open').toHaveLength(published);
      game.run(1_000);
      expect(publish.mock.calls, 'paused frame must not publish presence').toHaveLength(published);
      expect(otherHands(game), 'paused scene must not offer a public action').toEqual([]);
      expect(meeting.given).toEqual([]);
      expect(game.pictures(STAR)).toEqual([]);
      expect(game.texts().filter((words) => words.includes('0 / 3') || words.startsWith('2.'))).toEqual(lessonBeforePause);
      expect(control(game, 'Frame')).toBeUndefined();
    }

    const changed: Character = {
      gender: 'boy', name: 'Private Player', petName: 'Private Pet', age: 50, belt: 'grey-white', floor: 4,
      kimono: 'black', pet: 'cat', homeStop: 'isani',
    };
    const get = scene.registry.get.bind(scene.registry);
    vi.spyOn(scene.registry, 'get').mockImplementation((key) => key === CHARACTER_REGISTRY_KEY ? changed : get(key));
    assert(runtime.resume !== undefined);
    runtime.resume();
    expect(publish.mock.calls.length, 'only explicit resume republishes').toBeGreaterThan(published);
    expect(publish.mock.calls.at(-1)?.[2], 'resumed active practice stays unavailable').toBe(true);
    expect(meeting.sent.at(-1), 'resume must publish the new appearance without names, home, pet, floor, or belt').toEqual({
      place: 'club',
      character: { x: expect.any(Number), pose: 'stand', gender: 'boy', age: 50, kimono: 'black' },
    });
    expect(meeting.aways).toBe(1);
    expect(meeting.given).toEqual([]);
    expect(game.pictures(STAR)).toEqual([]);
    game.run(3_500);
    expect(control(game, 'Frame'), 'settings resizes must not consume demonstration time').toBeUndefined();
    game.run(100);
    expect(control(game, 'Frame')).toBeDefined();
    expect(game.pictures(WORN_BELT_GREY_WHITE), 'the refreshed practice belt').toHaveLength(1);
    expect(game.pictures(WORN_BELT_WHITE), 'the old actor belt must be destroyed').toEqual([]);
    tap(game, 'Close');
    game.run(20);
    expect(game.room, 'closing practice stays in the club').toBe('club');
    expect(game.pictures(BOY_GI).length, 'the changed character still wears the kimono').toBeGreaterThan(0);
    expect(game.pictures(WORN_BELT_GREY_WHITE), 'the refreshed belt stays on after practice closes').toHaveLength(1);
    expect(game.pictures(WORN_BELT_WHITE)).toEqual([]);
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
    expect(game.room).toBe('club');
    expect(game.pictures(BOY_GI).length, 'success preserves the changed kimono').toBeGreaterThan(0);
    expect(game.pictures(WORN_BELT_GREY_WHITE), 'success must not hide the selected belt').toHaveLength(1);
    expect(game.pictures(WORN_BELT_WHITE), 'success must not revive a stale belt').toEqual([]);

    tap(game, 'Practice');
    vi.spyOn(scene.registry, 'get').mockImplementation((key) => key === CHARACTER_REGISTRY_KEY ? { ...changed, belt: 'none' } : get(key));
    game.tap(buttonLayout(game.window.width, game.window.height).settings);
    game.run(10_000);
    runtime.resume();
    expect(game.pictures(WORN_BELT_GREY_WHITE), 'explicit no-belt removes the previous actor belt').toEqual([]);
    expect(game.pictures(WORN_BELT_WHITE)).toEqual([]);
    tap(game, 'Close');
    game.run(20);
    expect(game.pictures(BOY_GI).length, 'no-belt still wears the kimono after Close').toBeGreaterThan(0);
    expect(game.pictures(WORN_BELT_GREY_WHITE)).toEqual([]);
    expect(game.pictures(WORN_BELT_WHITE)).toEqual([]);
    expect(replace).not.toHaveBeenCalled();
  });
});
