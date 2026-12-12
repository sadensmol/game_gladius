import type * as Phaser from 'phaser';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { BED_BLANKET } from '../../assets';
import { pushUpButtonPlace } from '../../scenes/club';
import { CHARACTER_SETUP_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout, TrainingScene } from '../../scenes/training';
import { clearLog, shownNotices } from '../notices/notice-log';
import { FakeKeyboardGame, FRAME_MS } from './fake-keyboard-game';

const runtime = vi.hoisted(() => ({
  scene: undefined as unknown,
  resume: undefined as (() => void) | undefined,
  labels: [] as Phaser.GameObjects.Text[],
  hits: [] as { readonly shape: Phaser.GameObjects.Rectangle; enabled: boolean }[],
}));

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {
    constructor() {
      if (!(this instanceof TrainingScene)) return;
      runtime.scene = this;
      runtime.resume = undefined;
      runtime.labels = [];
      runtime.hits = [];
      let events: unknown;
      let factory: unknown;
      Object.defineProperty(this, 'events', {
        get: () => events,
        set: (value: { on: (event: string, handler: () => void) => unknown }) => {
          const on = value.on;
          value.on = (event, handler) => {
            if (event === 'wake') runtime.resume = handler;
            return on(event, handler);
          };
          events = value;
        },
      });
      Object.defineProperty(this, 'add', {
        get: () => factory,
        set: (value: Phaser.GameObjects.GameObjectFactory) => {
          const text = value.text.bind(value);
          value.text = (...args) => {
            const label = text(...args);
            runtime.labels.push(label);
            return label;
          };
          const rectangle = value.rectangle.bind(value);
          value.rectangle = (...args) => {
            const shape = rectangle(...args);
            const hit = { shape, enabled: false };
            runtime.hits.push(hit);
            const enable = shape.setInteractive.bind(shape);
            shape.setInteractive = (...options) => { hit.enabled = true; return enable(...options); };
            shape.disableInteractive = () => {
              hit.enabled = false;
              Object.assign(shape, { interactive: false });
              return shape;
            };
            return shape;
          };
          factory = value;
        },
      });
    }
  },
}));

const WINDOW = { width: 1180, height: 820 };
const SHORT_MS = 300;
const JUMP_MS = 1_000;
const PREPARATION_LIMIT_MS = 120_000;
const GAME_KEYS = ['ArrowRight', 'ArrowUp', 'Space'] as const;

function until(game: FakeKeyboardGame, reached: () => boolean): void {
  for (let elapsed = 0; elapsed < PREPARATION_LIMIT_MS && !reached(); elapsed += 100) {
    game.run(100);
  }
  expect(reached(), `the full requested state becomes observable: ${runtime.labels.filter((label) => label.visible).map((label) => label.text).join(' | ')}`).toBe(true);
}

function command(words: string): Phaser.GameObjects.Text | undefined {
  return runtime.labels.find((label) => label.visible && label.text === words && runtime.hits.some(({ shape, enabled }) =>
    shape.visible && enabled && Math.abs(label.x - shape.x) <= shape.displayWidth / 2 && Math.abs(label.y - shape.y) <= shape.displayHeight / 2));
}

function tapCommand(game: FakeKeyboardGame, words: string): void {
  const label = command(words);
  assert(label !== undefined, `${words} must be available`);
  game.tap({ x: label.x, y: label.y });
}

beforeEach(() => {
  clearLog();
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('club keyboard lifecycle', () => {
  it('refuses manual warm-up movement and restores walking, jumping and the exit after preparation', () => {
    const quiet = new FakeKeyboardGame({ room: 'club', from: 'clubStreet', kimonoOn: true });
    const game = new FakeKeyboardGame({ room: 'club', from: 'clubStreet', kimonoOn: true });

    for (const key of ['ArrowLeft', 'ArrowRight'] as const) {
      clearLog();
      game.keyDown(key);
      expect.soft(shownNotices(), `${key}: warm-up refusal before Up`).toEqual(['finishWarmUp']);
      clearLog();
      for (let repeat = 0; repeat < 3; repeat += 1) {
        game.repeatKey(key);
        game.run(100);
        quiet.run(100);
      }
      expect(shownNotices(), `${key}: repeats and frames emit no extra notices`).toEqual([]);
      expect(game.place(), `${key}: horizontal input preserves automatic movement`).toEqual(quiet.place());
      game.tapKey('ArrowUp');
      expect(shownNotices(), 'Up independently explains its refusal').toEqual(['finishWarmUp']);
      game.run(SHORT_MS);
      quiet.run(SHORT_MS);
      expect(game.place(), `${key}: only automatic warm-up movement`).toEqual(quiet.place());
      game.keyUp(key);
    }
    expect(game.isTextShown('Practice')).toBe(false);
    until(game, () => game.isTextShown('Practice'));
    const standing = game.place();
    game.holdKey('ArrowRight', SHORT_MS);
    expect(game.place().x - standing.x).toBeGreaterThan(20);
    game.tapKey('ArrowUp');
    expect(game.jumpsIn(JUMP_MS, standing.y)).toBe(1);
    game.walkTo('door');
    game.tapKey('Space');
    game.run(JUMP_MS);
    expect(game.opened).toEqual(['clubStreet']);
  });

  it.each(['resting', 'doing push-ups'] as const)('explains each horizontal refusal while %s without repeat spam', (state) => {
    const data = state === 'resting'
      ? { room: 'bedroom' as const }
      : { room: 'club' as const, from: 'clubStreet' as const, kimonoOn: true, late: true };
    const quiet = new FakeKeyboardGame(data);
    const game = new FakeKeyboardGame(data);
    const notice = state === 'resting' ? 'getUp' : 'doPushUps';
    for (const player of [quiet, game]) {
      if (state === 'resting') {
        player.walkTo('bed');
        player.tapKey('Space');
        expect(player.isPictureShown(BED_BLANKET)).toBe(true);
      } else {
        player.tap(pushUpButtonPlace(WINDOW.width, WINDOW.height));
        expect(player.isTextShown('1 / 100')).toBe(true);
      }
    }

    for (const key of ['ArrowLeft', 'ArrowRight'] as const) {
      clearLog();
      game.keyDown(key);
      expect.soft(shownNotices(), `${key}: ${state} refusal before Up`).toEqual([notice]);
      clearLog();
      for (let repeat = 0; repeat < 3; repeat += 1) {
        game.repeatKey(key);
        game.run(100);
        quiet.run(100);
      }
      expect(shownNotices(), `${key}: repeats and frames emit no extra notices`).toEqual([]);
      expect(game.place(), `${key}: only the existing ${state} pose changes`).toEqual(quiet.place());
      game.tapKey('ArrowUp');
      expect(shownNotices(), 'Up independently explains its refusal').toEqual([notice]);
      game.run(SHORT_MS);
      quiet.run(SHORT_MS);
      expect(game.place(), `${key}: movement remains blocked after Up`).toEqual(quiet.place());
      game.keyUp(key);
    }
  });

  it('blocks ordinary keys during practice and restores them after the third completed answer', () => {
    const game = new FakeKeyboardGame({ room: 'club', from: 'clubStreet', kimonoOn: true });
    until(game, () => game.isTextShown('Practice'));
    game.walkTo('door');
    tapCommand(game, 'Practice');
    until(game, () => command('Frame') !== undefined);
    const before = game.place();

    for (const key of GAME_KEYS) game.keyDown(key);
    game.run(SHORT_MS);
    expect(game.place(), 'ordinary keys cannot move the practicing player').toEqual(before);
    expect(game.opened, 'space cannot use the nearby club exit').toEqual([]);
    expect(runtime.labels.some((label) => label.visible && label.text.endsWith('0 / 3'))).toBe(true);
    for (const key of GAME_KEYS) game.keyUp(key);

    for (const [index, move] of ['Frame', 'Hip escape', 'Technical stand-up'].entries()) {
      tapCommand(game, move);
      until(game, () => runtime.labels.some((label) => label.visible && label.text.endsWith(`${index + 1} / 3`))
        && command(index === 2 ? 'Practice' : 'Frame') !== undefined);
    }
    expect(game.isTextShown('Practice')).toBe(true);
    const standing = game.place();
    game.run(SHORT_MS);
    expect(game.place(), 'no jump or walk queues behind practice').toEqual(standing);
    game.tapKey('ArrowUp');
    expect(game.jumpsIn(JUMP_MS, standing.y)).toBe(1);
    game.holdKey('ArrowLeft', SHORT_MS);
    expect(standing.x - game.place().x).toBeGreaterThan(20);
    game.walkTo('door');
    game.tapKey('Space');
    game.run(JUMP_MS);
    expect(game.opened).toEqual(['clubStreet']);
  });

  it('forgets an arrow released in paused lesson settings before ordinary controls return', () => {
    const game = new FakeKeyboardGame({ room: 'club', from: 'clubStreet', kimonoOn: true });
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    until(game, () => game.isTextShown('Practice'));
    tapCommand(game, 'Practice');
    until(game, () => command('Frame') !== undefined);
    tapCommand(game, 'Frame');
    until(game, () => runtime.labels.some((label) => label.visible && label.text.endsWith('1 / 3')) && command('Frame') !== undefined);
    let paused = false;
    const launch = vi.fn(() => scene.scene);
    scene.scene.launch = launch;
    scene.scene.sleep = () => { paused = true; return scene.scene; };
    const keyboard = scene.input.keyboard;
    assert(keyboard !== null);
    const emit = keyboard.emit.bind(keyboard);
    vi.spyOn(keyboard, 'emit').mockImplementation((event, ...args) => paused ? false : emit(event, ...args));

    game.keyDown('ArrowRight');
    game.tap(buttonLayout(WINDOW.width, WINDOW.height).settings);
    expect(launch).toHaveBeenCalledWith(CHARACTER_SETUP_SCENE_KEY, { resumeTraining: true });
    expect(paused).toBe(true);
    game.keyUp('ArrowRight');
    game.run(FRAME_MS);
    assert(runtime.resume !== undefined);
    paused = false;
    runtime.resume();
    expect(runtime.labels.some((label) => label.visible && label.text.endsWith('1 / 3'))).toBe(true);
    tapCommand(game, 'Close');
    game.run(FRAME_MS);
    const standing = game.place();
    game.run(SHORT_MS);
    expect(game.place(), 'a key released in settings must not resume a walk').toEqual(standing);

    game.holdKey('ArrowRight', SHORT_MS);
    expect(game.place().x - standing.x, 'a fresh press still walks').toBeGreaterThan(20);
  });
});
