import { afterEach, beforeEach, describe, expect, it, vi, assert } from 'vitest';
import { TRAINER_START, TRAINER_HELLO, CLUB_DOOR, CLUB_DOOR_OPEN, CLUB_FLOOR, CLUB_WALLPAPER, FIGHTER, KNOCK, STREET_CORNER, TRAINER_LATE, AGE_CHEEKS, AGE_LAUGH_LINES, AGE_SMILE, BOY, BOY_BEARD, BOY_MOVING_FRONT, BOY_MOVING_SIDE, BOY_STUBBLE, GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE, EMBLEM, BOY_GI, BOY_GI_MOVING_FRONT, BOY_GI_MOVING_SIDE, GIRL_GI, GIRL_GI_MOVING_FRONT, GIRL_GI_MOVING_SIDE, STAR, COOKED_PASTA, FRIDGE_OPEN, METRO_STAIRS, MUG, PASSENGERS, PASSENGER_WALKS, SCHOOL_BUILDING, TRAIN_DOORS_OPEN, WORN_BELT_GREY_WHITE, WORN_BELT_WHITE, BJJ_SPEECH, BJJ_COACH } from '../assets';
import { boxOf, FakeGame, type Box, EVERY_WINDOW, FLOOR_TOP, IPAD_LANDSCAPE, ROOM_HEIGHT, ROOM_WIDTH, TOLERANCE, type WindowSize, IPAD_PORTRAIT, type End, type Picture, type Point, type Shown } from '../test-support/fake-game';
import { comeIn, isTrainingStarted, people, runWarmUp, comeInWithSettings, EVERYBODY, HELLO_KA, inWindow, roundsOf, START_TRAINING, turnBetween } from '../test-support/scene-helpers';
import { clearLog, noticeNow, nativeHud, clockAt, runUntil, shownNotices } from '../test-support/native-hud';
import { CHARACTER_REGISTRY_KEY, type Character, type Gender } from '../character';
import { GAME_AUDIO_KEY, BACKGROUND_MUSIC, GameAudio } from '../game-audio';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { type Notice, onNotice, hideNotice } from '../notices';
import { CharacterSetupScene } from './character-setup';
import { ClockScene } from './clock';
import { GameSettingsScene } from './game-settings';
import { buttonLayout, TrainingScene, type ButtonName, handPlace, type HandButton, type RoomPerson } from './training';
import { clockStripHeight } from './clock-place';
import { addSpeech, pushUpButtonPlace } from './club';
import { CHARACTER_SETUP_SCENE_KEY, TRAINING_SCENE_KEY, GAME_SETTINGS_SCENE_KEY } from './scene-keys';
import { TEXTS } from '../texts';
import { type Language, LANGUAGES } from '../language';
import { type Meeting, MEETING_KEY } from '../meet/meeting';
import { BOY_PLAYER, FakeMeeting, meetIn, otherBody, otherHands } from '../test-support/meet-server';
import { saveCharacterDraft } from '../character-memory';
import { type OtherPlayer, type SharedCharacter } from '../meet/wire';
import { personGait } from '../person-motion';
import { addOthers, type OthersStage } from './others';
import { walkedShare } from './person-place';
import { create } from '@bufbuild/protobuf';
import { type Inventory } from '../inventory';
import { HydrationStateSchema } from '../meet/gen/gladius/meet/v2/hydration_pb';
import { BufferedSocket, installActualSessions, sessionFrame, socketForNewGame, startActualGame, toWireInventory } from '../test-support/combined-game';
import { characterLook } from '../character-look';
import { bjjStage, startBjjLesson } from './bjj-training';
import { englishDevice, SchoolGame } from '../test-support/school-harness';
import EventEmitter from 'eventemitter3';
import type * as Phaser from 'phaser';

const sceneRuntime = vi.hoisted(() => ({
  scene: undefined as unknown,
  scenes: [] as object[],
  onConstruct: undefined as ((scene: any) => void) | undefined,
}));
vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Loader: { Events: { COMPLETE: 'complete', FILE_COMPLETE: 'filecomplete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class {
    constructor(_config?: unknown) {
      sceneRuntime.scenes.push(this);
      sceneRuntime.onConstruct?.(this);
    }
  },
}));

function stubDevice(draft: object, language = 'en') {
  const items = new Map<string, string>([['gladius.language', language], ['gladius.character', JSON.stringify(draft)]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, String(value)),
    removeItem: (key: string) => items.delete(key),
  });
  vi.stubGlobal('document', {
    createElement: () => ({ value: '', style: { cssText: '' }, addEventListener: () => undefined, blur: () => undefined, focus: () => undefined }),
  });
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('bjj-warm-up', () => {
function tapCommand(game: FakeGame, words: string): void {
  const command = game.shown().find((shown) => shown.kind === 'text' && shown.text === words);
  expect(command, words).toBeDefined();
  if (command === undefined) return;
  const { left, top, width, height } = boxOf(command);
  game.tap({ x: left + width / 2, y: top + height / 2 });
}

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
  clearLog();
});

afterEach(() => vi.unstubAllGlobals());

describe('BJJ practice after the integrated warm-up', () => {
  it('waits for the full warm-up and final trainer phrase before offering practice', () => {
    const game = comeIn({ player: { age: 30 } });
    let elapsedMs = 0;
    for (; elapsedMs < 120_000 && !isTrainingStarted(game); elapsedMs += 100) {
      expect(game.texts()).not.toContain('Practice');
      game.run(100);
    }
    expect(isTrainingStarted(game)).toBe(true);
    expect(elapsedMs).toBeGreaterThan(15_000);
    expect(game.texts()).not.toContain('Practice');
    game.run(1_600);
    expect(game.texts()).not.toContain('Practice');
    game.run(400);
    expect(game.texts()).toContain('Practice');
    expect(people(game)).toHaveLength(5);
    console.info(`Integrated warm-up reached the final phrase at ${elapsedMs} simulated milliseconds.`);
  });

  it('keeps classmates and completed preparation across practice replay and exit refusal', () => {
    const game = comeIn({ player: { age: 30 } });
    runWarmUp(game);
    game.run(2_000);
    tapCommand(game, 'Practice');
    game.run(5_400);
    tapCommand(game, 'Frame');
    game.run(1_600);
    expect(game.texts().some((words) => words.includes('1 / 3'))).toBe(true);
    game.tapDoor('right');
    expect(noticeNow()).toBe('closePractice');
    expect(game.opened).toEqual([]);
    tapCommand(game, 'Watch again');
    game.run(5_400);
    expect(game.texts().some((words) => words.includes('0 / 3'))).toBe(true);
    expect(people(game)).toHaveLength(5);
    expect(game.sounds.filter((key) => key === TRAINER_START.en.key)).toHaveLength(1);
    tapCommand(game, 'Close');
    expect(game.texts()).toContain('Practice');
    expect(people(game)).toHaveLength(5);
  });
});
});

describe('warm-up-settings', () => {
const SIZE = { width: 1180, height: 820 };
const PLAYER: Character = { gender: 'boy', age: 10, name: 'Nika', pet: 'none', belt: 'white', kimono: 'blue', floor: 3 };
const FINGER = { id: 1, isDown: true };
type Handler = (...args: unknown[]) => void;
type Field = { value: string; fire: () => void };
type Drawn = {
  kind: string; key: string; text: string; x: number; y: number; width: number; height: number;
  angle: number; visible: boolean; interactive: boolean; handlers: Map<string, Handler[]>;
};
type SceneData = { readonly resumeTraining?: boolean };
type State = { nodes: Drawn[]; fields: Field[]; events: Map<string, Handler[]>; active: boolean };

function fluent<T extends object>(own: T): T {
  const proxy: T = new Proxy(own, { get: (target, key) => key in target || key === 'then' ? Reflect.get(target, key) : () => proxy });
  return proxy;
}

function runningClub() {
  const training = new TrainingScene();
  const scenes = new Map<string, TrainingScene | CharacterSetupScene | GameSettingsScene>([
    ['training', training], ['character-setup', new CharacterSetupScene()], ['game-settings', new GameSettingsScene()],
  ]);
  const effects: string[] = [];
  const loadedAudio = new Set<string>();
  const registry = new Map<string, unknown>([
    [CHARACTER_REGISTRY_KEY, PLAYER],
    [GAME_AUDIO_KEY, { enterRoom: () => undefined, leaveRoom: () => undefined, pauseRoom: () => undefined, resumeRoom: () => undefined, applySettings: () => undefined,
      playSpeech: ({ key }: { key: string }) => { effects.push(key); return undefined; },
      playEffect: ({ key }: { key: string }) => effects.push(key) }],
  ]);
  const states = new Map<string, State>();
  const transitions: string[] = [];
  let current = 'training';
  let next: (() => void) | undefined;
  let updateHud = (): void => undefined;
  let time = 0;
  let notice: Notice | undefined;
  onNotice((value) => { notice = value; });
  const state = (key: string): State => states.get(key) ?? expect.fail(`missing scene ${key}`);
  const shown = (key = current): Drawn[] => state(key).nodes.filter((node) => node.visible);
  const objects = (key: string) => {
    const draw = (kind: string, x = 0, y = 0, width = 1, height = 1, content = '') => {
      const node: Drawn = { kind, key: kind === 'image' ? content : '', text: kind === 'text' ? content : '', x, y, width, height,
        angle: 0, visible: true, interactive: false, handlers: new Map() };
      state(key).nodes.push(node);
      const set = (change: Partial<Drawn>): object => Object.assign(node, change) && object;
      const object: object = fluent(Object.assign(node, {
        setPosition: (x: number, y: number) => set({ x, y }), setX: (x: number) => set({ x }), setY: (y: number) => set({ y }),
        setDisplaySize: (width: number, height: number) => set({ width, height }), setAngle: (angle: number) => set({ angle }),
        setTexture: (key: string) => set({ key }), setText: (text: string) => set({ text }), setVisible: (visible: boolean) => set({ visible }),
        setInteractive: () => set({ interactive: true }), destroy: () => set({ visible: false, interactive: false }),
        on: (event: string, callback: Handler) => { node.handlers.set(event, [...(node.handlers.get(event) ?? []), callback]); return object; },
      }));
      return object;
    };
    return {
      image: (x: number, y: number, key: string) => draw('image', x, y, 1, 1, key),
      text: (x: number, y: number, text: string) => draw('text', x, y, 100, 20, text),
      circle: (x: number, y: number, radius: number) => draw('circle', x, y, radius * 2, radius * 2),
      rectangle: (x: number, y: number, width: number, height: number) => draw('rectangle', x, y, width, height),
      triangle: () => draw('triangle'), graphics: () => draw('graphics'), container: () => fluent({}),
      dom: (_x: number, _y: number, field: Field) => { state(key).fields.push(field); return fluent({}); },
    };
  };
  const registryApi = { get: (key: string) => registry.get(key), set: (key: string, value: unknown) => registry.set(key, value) };
  const emit = (key: string, event: string): void => { for (const callback of [...(state(key).events.get(event) ?? [])]) callback(); };
  const open = (key: string, data?: SceneData): void => {
    const scene = scenes.get(key) ?? expect.fail(`unknown scene ${key}`);
    states.set(key, { nodes: [], fields: [], events: new Map(), active: true });
    current = key;
    const events = state(key).events;
    Object.assign(scene, {
      add: objects(key), registry: registryApi, input: fluent({}), tweens: fluent({}), scale: fluent({ ...SIZE }), cameras: { main: fluent({}) },
      cache: { audio: { exists: () => true } }, sound: fluent({}),
      load: fluent({ audio: (sound: string) => loadedAudio.add(sound) }),
      events: {
        on: (event: string, callback: Handler) => events.set(event, [...(events.get(event) ?? []), callback]),
        off: (event: string, callback: Handler) => events.set(event, (events.get(event) ?? []).filter((each) => each !== callback)),
        once: (event: string, callback: Handler) => {
          const once = () => { events.set(event, (events.get(event) ?? []).filter((each) => each !== once)); callback(); };
          events.set(event, [...(events.get(event) ?? []), once]);
        },
      },
      scene: {
        sleep: () => { state(key).active = false; transitions.push(`sleep:${key}`); },
        launch: (other: string, data?: SceneData) => { next = () => open(other, data); },
        wake: (other: string) => { next = () => { current = other; state(other).active = true; emit(other, 'wake'); }; },
        stop: () => { emit(key, 'shutdown'); states.delete(key); },
        start: () => expect.fail('settings must not replace the running club'),
        restart: () => expect.fail('settings must not restart the running club'),
      },
    });
    if (scene === training) {
      const hud = nativeHud(training);
      Object.assign(training, { scene: hud.plugin });
      updateHud = hud.update;
    }
    if ('preload' in scene) scene.preload();
    if (scene instanceof TrainingScene) scene.create({ room: 'club', kimonoOn: true });
    else if (scene instanceof CharacterSetupScene) scene.create(data);
    else scene.create();
  };
  states.set('clock', { nodes: [], fields: [], events: new Map(), active: true });
  const clock = new ClockScene();
  Object.assign(clock, { add: objects('clock'), registry: registryApi, scale: fluent({ ...SIZE }),
    scene: { isActive: (key: string) => states.get(key)?.active === true } });
  clock.create();
  open('training');
  const tap = (node: Drawn): void => {
    for (const callback of node.handlers.get('pointerdown') ?? []) callback(FINGER, 0, 0);
    const action = next; next = undefined; action?.();
  };
  const run = (ms: number): void => {
    for (let elapsed = 0; elapsed < ms;) {
      const delta = Math.min(16, ms - elapsed); elapsed += delta; time += delta;
      clock.update(time, delta);
      if (state('training').active) training.update(time, delta);
      updateHud();
    }
  };
  return {
    run, effects, loadedAudio, transitions,
    clock: registry.get(GAME_CLOCK_KEY) as GameClock,
    character: () => registry.get(CHARACTER_REGISTRY_KEY),
    current: () => current, notice: () => notice,
    bodies: () => shown('training').filter(({ kind, key }) => kind === 'image' && /^room-(boy|girl)(-moving-(front|side))?$/.test(key)),
    button: (name: keyof ReturnType<typeof buttonLayout>) => {
      const { x, y } = buttonLayout(SIZE.width, SIZE.height)[name];
      tap(shown().find((node) => node.interactive && node.kind === 'circle' && node.x === x && node.y === y) ?? expect.fail(`no ${name}`));
    },
    words: (text: string) => {
      const label = shown().find((node) => node.text === text) ?? expect.fail(`no ${text}`);
      tap(shown().filter((node) => node.interactive && Math.abs(node.x - label.x) <= node.width / 2 && Math.abs(node.y - label.y) <= node.height / 2).at(-1) ?? expect.fail(`no control for ${text}`));
    },
    captions: () => shown().filter((node) => node.kind === 'text').map((node) => node.text),
    field: (value: string) => { const field = state(current).fields[0] ?? expect.fail('no name field'); field.value = value; field.fire(); },
  };
}

function snapshot(nodes: Drawn[]) {
  return nodes.map(({ key, x, y, width, height, angle }) => ({ key, x, y, width, height, angle }));
}

beforeEach(() => {
  const stored = new Map([['gladius.character', JSON.stringify(PLAYER)], ['gladius.language', 'en']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) });
  vi.stubGlobal('document', { createElement: () => {
    let input: Handler = () => undefined;
    return { value: '', style: {}, blur: () => undefined,
      addEventListener: (event: string, handler: Handler) => { if (event === 'input') input = handler; }, fire: () => input() };
  } });
});
afterEach(() => vi.unstubAllGlobals());

describe('integrated warm-up and settings', () => {
  it('pauses and resumes the same course and classmates across both real settings screens', () => {
    const game = runningClub();
    game.run(4_000);
    for (const kind of ['gameSettings', 'settings'] as const) {
      const people = game.bodies();
      const before = snapshot(people);
      const time = game.clock.totalMs();
      game.button('left');
      expect(game.notice()).toBe('finishWarmUp');
      game.button(kind);
      expect(game.notice()).toBeUndefined();
      game.run(12_000);
      expect(game.clock.totalMs()).toBe(time);
      expect(snapshot(game.bodies())).toEqual(before);
      game.words(kind === 'gameSettings' ? 'Back' : 'Done');
      expect(game.bodies()).toEqual(people);
      expect(snapshot(game.bodies())).toEqual(before);
      game.run(400);
      expect(snapshot(game.bodies())).not.toEqual(before);
    }
    game.run(90_000);
    expect(game.bodies()).toHaveLength(5);
    expect(game.effects.filter((key) => key === TRAINER_HELLO.en.key)).toHaveLength(1);
    expect(game.effects.filter((key) => key === TRAINER_START.en.key)).toHaveLength(1);
    expect(game.loadedAudio.has(TRAINER_START.en.key)).toBe(true);
    expect(game.transitions).toEqual(['sleep:training', 'sleep:training']);
  });

  it('keeps warm-up progress while missing-answer notices reject an invalid character edit', () => {
    const game = runningClub();
    game.run(4_000);
    const people = game.bodies();
    const before = snapshot(people);
    const character = game.character();
    const time = game.clock.totalMs();
    game.button('settings');
    game.field('   ');
    game.words('Done');
    expect(game.current()).toBe('character-setup');
    expect(game.notice()).toBe('missingName');
    game.run(12_000);
    expect(game.clock.totalMs()).toBe(time);
    expect(game.character()).toBe(character);
    expect(snapshot(game.bodies())).toEqual(before);
    game.field('New Nika');
    expect(game.notice()).toBeUndefined();
    game.words('Done');
    expect(game.current()).toBe('training');
    expect(game.bodies()).toEqual(people);
    expect(snapshot(game.bodies())).toEqual(before);
    expect(game.character()).toMatchObject({ name: 'New Nika' });
    game.run(400);
    expect(snapshot(game.bodies())).not.toEqual(before);
    expect(game.effects.filter((key) => key === TRAINER_HELLO.en.key)).toHaveLength(1);
  });

  it('retains the actual BJJ demonstration and unfinished answer across both settings screens', () => {
    const control = runningClub();
    const game = runningClub();
    const warmUpStepMs = 160;
    const warmUpLimitMs = 90_000;
    for (const club of [control, game]) {
      for (let elapsed = 0; elapsed < warmUpLimitMs && !club.captions().includes('Practice'); elapsed += warmUpStepMs) {
        club.run(Math.min(warmUpStepMs, warmUpLimitMs - elapsed));
      }
      club.words('Practice');
      club.run(1_800);
    }
    game.button('settings');
    game.run(12_000);
    game.words('Done');
    expect(game.captions()).toEqual(control.captions());
    for (const club of [control, game]) {
      club.run(3_600);
      club.words('Frame');
      club.run(500);
    }
    const before = snapshot(game.bodies());
    game.button('gameSettings');
    game.run(12_000);
    game.words('Back');
    expect(snapshot(game.bodies())).toEqual(before);
    expect(game.captions()).toEqual(control.captions());
    for (const club of [control, game]) {
      club.run(1_544);
    }
    expect(game.captions()).toEqual(control.captions());
    for (const club of [control, game]) {
      club.run(2);
      club.words('Hip escape');
      club.run(2_100);
      club.words('Technical stand-up');
      club.run(2_100);
    }
    expect(game.captions()).toEqual(control.captions());
    expect(game.captions().some((text) => text.includes('3 / 3'))).toBe(true);
    expect(game.transitions).toEqual(['sleep:training', 'sleep:training']);
  });
});
});

describe('club-door', () => {
const FRAME_MS = 20;
// the open door leads in within this time
const DOOR_TIME_MS = 1_000;
// the knock, and the way in
const KNOCK_TIME_MS = 3_000;
// between a door and the character that came through it, in the 800x600 room
const BESIDE_DOOR_GAP = 10;
// in the 400x400 frame of a person the drawing is 240 wide
const DRAWN_WIDTH_SHARE = 240 / 400;
// two pieces of a wall or a floor may lie over each other by this many pixels, so that no line shows between them
const SEAM = 2;

// the character in front of the club door
function atClubDoor(clock: GameClock): FakeGame {
  const game = new FakeGame({ room: 'clubStreet', from: 'universityStreet', kimonoOn: true }, { clock });
  game.approach('left');
  expect(game.isHandShown('left'), 'the hand on the club door').toBe(true);
  return game;
}

function inClub(size?: WindowSize): FakeGame {
  return new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { clock: clockAt('tuesday', 9), size });
}

function expectOpen(game: FakeGame, when: string): void {
  game.expectDoor(CLUB_DOOR_OPEN, 'left');
  expect(game.pictures(CLUB_DOOR), `${when}: the closed door`).toEqual([]);
  expect(game.isHandCrossedOut('left'), `${when}: a crossed-out hand`).toBe(false);
}

function expectClosed(game: FakeGame, when: string): void {
  game.expectDoor(CLUB_DOOR, 'left');
  expect(game.pictures(CLUB_DOOR_OPEN), `${when}: the open door`).toEqual([]);
  expect(game.isHandCrossedOut('left'), `${when}: a crossed-out hand`).toBe(false);
}

// pieces in the shape of the picture, side by side over the whole width of the window, each from its top down to its end
function expectCovered(pieces: readonly Box[], size: { readonly width: number; readonly top: number; readonly bottom: number; readonly shape: number }, label: string): void {
  expect(pieces.length, `${label}: pieces`).toBeGreaterThan(0);
  let right = 0;
  for (const piece of [...pieces].sort((a, b) => a.left - b.left)) {
    expect(piece.left, `${label}: no gap`).toBeLessThanOrEqual(right + TOLERANCE);
    right = Math.max(right, piece.left + piece.width);
    expect(Math.abs(piece.top - size.top), `${label}: top ${piece.top} against ${size.top}`).toBeLessThanOrEqual(SEAM);
    expect(piece.top + piece.height, `${label}: down to its end`).toBeGreaterThanOrEqual(size.bottom - TOLERANCE);
    expect(Math.abs(piece.height - piece.width / size.shape), `${label}: shape`).toBeLessThanOrEqual(SEAM);
  }
  expect(right, `${label}: up to the right edge`).toBeGreaterThanOrEqual(size.width - TOLERANCE);
}

// the wall and the mats over the whole window, the trainer in the left half on the mats, the way out at the right end
function expectClubFills(game: FakeGame): void {
  const { width, height } = game.window;
  const floorTop = (height * FLOOR_TOP) / ROOM_HEIGHT;
  const roomScale = Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
  const wall = game.pictures(CLUB_WALLPAPER)[0];
  const worldAnchored = wall !== undefined && Math.abs(wall.x - (width - ROOM_WIDTH * roomScale) / 2) > TOLERANCE;
  for (const { picture, ...place } of [
    { picture: CLUB_WALLPAPER, top: 0, bottom: floorTop, shape: 800 / 420 },
    { picture: CLUB_FLOOR, top: floorTop, bottom: height, shape: 800 / 180 },
  ]) {
    expectCovered(game.pictures(picture).map(boxOf), { width, ...place }, `${picture.key} in ${width}x${height}`);
  }
  const trainers = game.pictures(FIGHTER).map(boxOf);
  expect(trainers, `the trainer in ${width}x${height}`).toHaveLength(1);
  for (const { left, top, width: trainerWidth, height: trainerHeight } of trainers) {
    const middle = left + trainerWidth / 2;
    const scale = Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
    const trainingLeft = worldAnchored ? game.doorAt('right').left - 640 * scale : (width - ROOM_WIDTH * scale) / 2;
    expect(middle > trainingLeft && middle < trainingLeft + 400 * scale, `the trainer in ${width}x${height}: in the left half of the training area`).toBe(true);
    expect(middle > 0 && middle < width, `the trainer in ${width}x${height}: visible`).toBe(true);
    const feet = top + trainerHeight;
    expect(feet > floorTop && feet <= height + TOLERANCE, `the trainer in ${width}x${height}: on the floor`).toBe(true);
  }
  game.expectDoor(CLUB_DOOR, 'right');
}

// the wall and the settings button are the only things there
function expectClockStripFree(game: FakeGame): void {
  const { width, height } = game.window;
  const strip = clockStripHeight(width, height);
  const { settings, gameSettings } = buttonLayout(width, height);
  const scale = Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
  const wall = game.pictures(CLUB_WALLPAPER)[0];
  const worldAnchored = wall !== undefined && Math.abs(wall.x - (width - ROOM_WIDTH * scale) / 2) > TOLERANCE;
  const settingsX = worldAnchored ? Math.max(settings.x, Math.max(22, settings.radius) + 8) : settings.x;
  const settingsY = worldAnchored ? Math.max(settings.y, Math.max(22, settings.radius) + 8) : settings.y;
  const gameSettingsX = worldAnchored ? Math.min(gameSettings.x, width - Math.max(22, gameSettings.radius) - 8) : gameSettings.x;
  const gameSettingsY = worldAnchored ? Math.max(gameSettings.y, Math.max(22, gameSettings.radius) + 8) : gameSettings.y;
  const over = game
    .shown()
    .filter((shown) => shown.kind !== 'graphics' && (shown.kind !== 'text' || shown.text !== '') && !game.pictures(CLUB_WALLPAPER).includes(shown))
    .filter(({ x, y }) => Math.hypot(x - settingsX, y - settingsY) > TOLERANCE)
    .filter((shown) => shown.kind !== 'circle' || Math.hypot(shown.x - gameSettingsX, shown.y - gameSettingsY) > TOLERANCE)
    .filter((shown) => boxOf(shown).top < strip - TOLERANCE);
  expect(
    over.map(({ kind, key, text }) => `${kind} ${key}${text}`),
    `under the clock in ${width}x${height}`,
  ).toEqual([]);
}

describe('the club door on the street', () => {
  it('stands open with a plain hand before the training (TECH-131 AC1)', () => {
    expectOpen(atClubDoor(clockAt('tuesday', 8)), 'on Tuesday at 8:00');
    expectOpen(atClubDoor(clockAt('saturday', 16, 59)), 'on Saturday at 16:59');
  });

  it('is closed with a plain hand after the start (TECH-131 AC2)', () => {
    expectClosed(atClubDoor(clockAt('thursday', 10)), 'on Thursday at 10:00');
    expectClosed(atClubDoor(clockAt('saturday', 23, 59)), 'on Saturday at 23:59');
  });

  it('is crossed out from midnight after a training day, and a tap does nothing (TECH-131 AC3)', () => {
    const clock = clockAt('tuesday', 23, 59);
    const game = atClubDoor(clock);
    expectClosed(game, 'on Tuesday at 23:59');

    runUntil(clock, 0, 0);
    game.run(FRAME_MS);
    expect(game.isHandShown('left'), 'the hand on Wednesday').toBe(true);
    expect(game.isHandCrossedOut('left'), 'the crossed-out hand on Wednesday').toBe(true);

    game.tapDoor('left');
    game.run(KNOCK_TIME_MS);
    expect(game.opened, 'rooms opened on Wednesday').toEqual([]);
    expect(game.sounds, 'sounds on Wednesday').toEqual([]);
    game.expectDoor(CLUB_DOOR, 'left');
  });

  it('gets a plain hand and opens at midnight before a training day (TECH-131 AC3)', () => {
    const clock = clockAt('wednesday', 23, 59);
    const game = atClubDoor(clock);
    expect(game.isHandCrossedOut('left'), 'the crossed-out hand on Wednesday').toBe(true);

    runUntil(clock, 0, 0);
    game.run(FRAME_MS);
    expectOpen(game, 'on Thursday at 0:00');
  });

  it('closes at the moment the training starts while the player stands there (TECH-131 AC4)', () => {
    const clock = clockAt('tuesday', 9, 59);
    const game = atClubDoor(clock);
    expectOpen(game, 'at 9:59');

    runUntil(clock, 10, 0);
    game.run(FRAME_MS);
    expectClosed(game, 'at 10:00');

    game.tapHand('left');
    game.run(KNOCK_TIME_MS);
    expect(game.sounds, 'sounds after a tap at 10:00').toContain(KNOCK.key);
  });

  it('lets in a player who tapped it just before the start, in time (TECH-131 AC4)', () => {
    const clock = clockAt('tuesday', 9, 59);
    const game = atClubDoor(clock);
    game.tapHand('left');
    game.run(FRAME_MS);
    runUntil(clock, 10, 0);
    game.run(FRAME_MS);
    expectOpen(game, 'after the tap at 9:59');

    game.run(DOOR_TIME_MS);
    expect(game.room, 'behind the door').toBe('club');
    expect(game.counters(), 'push-ups').toEqual([]);
    expect(game.sounds, 'sounds').not.toContain(KNOCK.key);
  });
});

describe('the way into the club', () => {
  it('leads through the open door to the trainer, and the right door leads back beside the club door (TECH-131 AC5)', () => {
    const game = atClubDoor(clockAt('tuesday', 9));
    game.tapHand('left');
    game.run(DOOR_TIME_MS);
    expect(game.room, 'behind the club door').toBe('club');
    expectClubFills(game);

    game.walk('right');
    expect(game.isHandShown('right'), 'the hand on the way out').toBe(true);
    expect(game.isHandCrossedOut('right'), 'a crossed-out hand on the way out').toBe(false);
    game.tapHand('right');
    game.run(DOOR_TIME_MS);
    expect(game.room, 'behind the way out').toBe('clubStreet');
    const { width } = boxOf(game.body());
    const door = game.doorAt('left');
    const gap = game.bodyMiddle().x - (DRAWN_WIDTH_SHARE * width) / 2 - (door.left + door.width);
    const scale = Math.min(IPAD_LANDSCAPE.width / ROOM_WIDTH, IPAD_LANDSCAPE.height / ROOM_HEIGHT);
    expect(Math.abs(gap - BESIDE_DOOR_GAP * scale), 'from the club door to the character').toBeLessThanOrEqual(TOLERANCE);
    game.expectDoor(STREET_CORNER, 'right');
  });

  it('opens into a club that fills every window, with only the wall under the clock (TECH-131 AC5)', () => {
    const resized = inClub({ width: 0, height: 0 });
    for (const size of EVERY_WINDOW) {
      resized.resize(size);
      for (const game of [inClub(size), resized]) {
        expectClubFills(game);
        expectClockStripFree(game);
      }
    }
  });

  it('goes with a knock on the closed door, which then opens (TECH-131 AC7)', () => {
    const game = atClubDoor(clockAt('tuesday', 11));
    game.tapHand('left');
    game.run(FRAME_MS);
    expect(game.sounds, 'sounds at the tap').toEqual([KNOCK.key]);
    expect(game.pictures(CLUB_DOOR), 'the closed door at the knock').toHaveLength(1);
    expect(game.pictures(CLUB_DOOR_OPEN), 'the open door at the knock').toEqual([]);

    let hasOpened = false;
    for (let passed = 0; passed < KNOCK_TIME_MS && game.opened.length === 0; passed += FRAME_MS) {
      hasOpened ||= game.pictures(CLUB_DOOR_OPEN).length === 1;
      game.run(FRAME_MS);
    }
    expect(hasOpened, 'the door opened after the knock').toBe(true);
    expect(game.opened, 'rooms opened').toEqual(['club']);
  });

  it('goes with one knock and opens once after several fast taps (TECH-131 AC7)', () => {
    const game = atClubDoor(clockAt('saturday', 18));
    for (let tap = 0; tap < 5; tap += 1) {
      game.tapDoor('left');
      game.run(100);
    }
    game.run(KNOCK_TIME_MS);
    expect(
      game.sounds.filter((key) => key === KNOCK.key),
      'knocks',
    ).toHaveLength(1);
    expect(game.opened, 'rooms opened').toEqual(['club']);
  });

  it('opens after the knock without its sound too (TECH-131 AC7)', () => {
    const game = new FakeGame({ room: 'clubStreet', from: 'universityStreet', kimonoOn: true }, { clock: clockAt('tuesday', 11), hasSounds: false });
    game.approach('left');
    game.tapHand('left');
    game.run(KNOCK_TIME_MS);
    expect(game.opened, 'rooms opened').toEqual(['club']);
  });
});
});

describe('club-room', () => {
const LANGUAGE_KEY = 'gladius.language';
const CODES = ['ka', 'ru', 'uk', 'en'] as const;
type Code = (typeof CODES)[number];

const HELLO: Readonly<Record<Code, string>> = {
  ka: 'გამარჯობა! მოდი ვარჯიშზე!',
  ru: 'Привет! Приходи на тренировку!',
  uk: 'Привіт! Приходь на тренування!',
  en: 'Hi! Come to training!',
};
const LATE: Readonly<Record<Code, Readonly<Record<Gender, string>>>> = {
  ka: { girl: 'დაიგვიანე! ასი აჯიმანია გააკეთე!', boy: 'დაიგვიანე! ასი აჯიმანია გააკეთე!' },
  ru: { girl: 'Ты опоздала! Отожмись сто раз!', boy: 'Ты опоздал! Отожмись сто раз!' },
  uk: { girl: 'Ти запізнилася! Віджмися сто разів!', boy: 'Ти запізнився! Віджмися сто разів!' },
  en: { girl: 'You are late! Do a hundred push-ups!', boy: 'You are late! Do a hundred push-ups!' },
};

// the trainer has said the phrase
const SPEECH_MS = 1_500;
// the last push-up has ended
const PUSH_UP_MS = 3_000;
const DOOR_TIME_MS = 1_000;
const KNOCK_TIME_MS = 3_000;
// between two fast taps
const TAP_MS = 20;

type Options = {
  readonly late?: boolean;
  readonly language?: Code;
  readonly player?: Partial<Character>;
  readonly size?: WindowSize;
  readonly hasSounds?: boolean;
};

// the player in the club at 11:00 of a Tuesday when late, else at 9:00
function inClub({ late = false, language = 'ka', player, size, hasSounds }: Options = {}): FakeGame {
  vi.stubGlobal('localStorage', { getItem: (key: string) => (key === LANGUAGE_KEY ? language : null), setItem: () => undefined });
  const clock = clockAt('tuesday', late ? 11 : 9);
  const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true, ...(late ? { late } : {}) }, { clock, player, size, hasSounds });
  game.run(SPEECH_MS);
  return game;
}

function pushUp(game: FakeGame, times: number): void {
  for (let tap = 0; tap < times; tap += 1) {
    game.tapPushUp();
    game.run(TAP_MS);
  }
}

// from 0, to the right
function turnOf({ angle }: { readonly angle: number }): number {
  return ((angle % 360) + 360) % 360;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the trainer', () => {
  it('says hello to a player in time, with no push-ups (TECH-131 AC6)', () => {
    const game = inClub();

    expect(game.texts(), 'texts').toContain(HELLO.ka);
    expect(game.sounds, 'sounds').toEqual([TRAINER_HELLO.ka.key]);
    expect(game.pushUpButton(), 'a push-up button').toBeUndefined();
    expect(game.counters(), 'counters').toEqual([]);
  });

  it('shows the words of both phrases when no sound was loaded (TECH-131 AC6)', () => {
    expect(inClub({ hasSounds: false }).texts(), 'in time').toContain(HELLO.ka);
    expect(inClub({ late: true, hasSounds: false }).texts(), 'late').toContain(LATE.ka.girl);
  });

  it('tells a late player to do push-ups, with a button and a counter (TECH-131 AC8)', () => {
    const game = inClub({ late: true });

    expect(game.texts(), 'texts').toContain(LATE.ka.girl);
    expect(game.texts(), 'texts').not.toContain(HELLO.ka);
    expect(game.sounds, 'sounds').toEqual([TRAINER_LATE.ka.girl.key]);
    expect(game.counters(), 'counters').toEqual(['0 / 100']);
    expect(game.pushUpButton(), 'the push-up button').toBeDefined();
  });

  it('tells it after the knock on the closed door (TECH-131 AC8)', () => {
    const game = new FakeGame({ room: 'clubStreet', from: 'universityStreet', kimonoOn: true }, { clock: clockAt('thursday', 12) });
    game.approach('left');
    game.tapHand('left');
    game.run(KNOCK_TIME_MS + SPEECH_MS);

    expect(game.texts(), 'texts').toContain(LATE.ka.girl);
    expect(game.sounds, 'sounds').toContain(TRAINER_LATE.ka.girl.key);
    expect(game.counters(), 'counters').toEqual(['0 / 100']);
  });

  it('speaks each language, to a girl and to a boy (TECH-131 AC12)', () => {
    for (const language of CODES) {
      for (const gender of ['girl', 'boy'] as const) {
        const label = `${language}, ${gender}`;
        const inTime = inClub({ language, player: { gender } });
        expect(inTime.texts(), `${label}, in time: texts`).toContain(HELLO[language]);
        expect(inTime.sounds, `${label}, in time: sounds`).toEqual([TRAINER_HELLO[language].key]);

        const late = inClub({ late: true, language, player: { gender } });
        expect(late.texts(), `${label}, late: texts`).toContain(LATE[language][gender]);
        expect(late.sounds, `${label}, late: sounds`).toEqual([TRAINER_LATE[language][gender].key]);
      }
    }
  });
});

describe('the push-up button', () => {
  it('is inside every window, apart from the other buttons (TECH-131 AC8)', () => {
    const game = inClub({ late: true, size: { width: 0, height: 0 } });
    for (const size of EVERY_WINDOW) {
      game.resize(size);
      const label = `in ${size.width}x${size.height}`;
      expect(game.pushUpButton(), `the button ${label}`).toBeDefined();
      const { x, y, radius } = pushUpButtonPlace(size.width, size.height);
      expect(radius, `its radius ${label}`).toBeGreaterThan(0);
      expect(x - radius >= 0 && x + radius <= size.width && y - radius >= 0 && y + radius <= size.height, `inside the window ${label}`).toBe(true);
      for (const [name, other] of Object.entries(buttonLayout(size.width, size.height))) {
        expect(Math.hypot(x - other.x, y - other.y), `from the button "${name}" ${label}`).toBeGreaterThanOrEqual(radius + other.radius);
      }
    }
  });

  it('counts each tap, and the character moves down and up on the floor (TECH-131 AC9)', () => {
    const game = inClub({ late: true });
    const standing = game.bodyMiddle();

    for (const counter of ['1 / 100', '2 / 100', '3 / 100']) {
      game.tapPushUp();
      const heights: number[] = [];
      for (let frame = 0; frame < 50; frame += 1) {
        game.run(TAP_MS);
        heights.push(game.bodyMiddle().y);
      }
      expect(game.counters(), 'the counter').toEqual([counter]);
      expect(Math.abs(turnOf(game.body()) - 90), `${counter}: degrees from lying with the head to the right`).toBeLessThanOrEqual(30);
      expect(heights.at(-1), `${counter}: lower than standing`).toBeGreaterThan(standing.y);
      expect(Math.max(...heights) - Math.min(...heights), `${counter}: down and up`).toBeGreaterThan(1);
    }
  });

  it('counts taps in one frame and one long press as single taps, and keeps the count in a turned window (TECH-131 AC9)', () => {
    const game = inClub({ late: true });
    for (let tap = 0; tap < 5; tap += 1) {
      game.tapPushUp();
    }
    game.run(TAP_MS);
    expect(game.counters(), 'after five taps in one frame').toEqual(['5 / 100']);

    game.holdPushUp(PUSH_UP_MS);
    expect(game.counters(), 'after a long press').toEqual(['6 / 100']);

    game.resize(IPAD_PORTRAIT);
    expect(game.counters(), 'in the turned window').toEqual(['6 / 100']);
    pushUp(game, 1);
    expect(game.counters(), 'after a tap in the turned window').toEqual(['7 / 100']);
  });

  it('is the only button that moves the character between push-ups (TECH-131 AC9)', () => {
    const game = inClub({ late: true });
    pushUp(game, 1);
    game.run(PUSH_UP_MS);
    const { x, y } = game.bodyMiddle();

    game.holdButton('left', 500);
    game.holdButton('up', 100);
    game.run(PUSH_UP_MS);

    expect(game.counters(), 'the counter').toEqual(['1 / 100']);
    expect(Math.hypot(game.bodyMiddle().x - x, game.bodyMiddle().y - y), 'the way of the character').toBeLessThanOrEqual(TOLERANCE);
  });
});

describe('a late player', () => {
  it('cannot leave before the push-ups: the hand on the door is crossed out (TECH-131 AC10)', () => {
    const game = inClub({ late: true });
    game.walk('right');
    expect(game.isHandShown('right'), 'the hand on the way out').toBe(true);
    expect(game.isHandCrossedOut('right'), 'the crossed-out hand').toBe(true);

    game.tapDoor('right');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened').toEqual([]);
  });

  it('cannot leave after 99 push-ups (TECH-131 AC10)', () => {
    const game = inClub({ late: true });
    game.walk('right');
    pushUp(game, 99);
    game.run(PUSH_UP_MS);
    expect(game.counters(), 'the counter').toEqual(['99 / 100']);

    game.tapDoor('right');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened').toEqual([]);
    expect(game.sounds, 'sounds').not.toContain(TRAINER_HELLO.ka.key);
  });

  it('hears hello after the hundredth push-up, stands up and can leave (TECH-131 AC11)', () => {
    const game = inClub({ late: true });
    pushUp(game, 100);
    game.run(PUSH_UP_MS);

    expect(game.texts(), 'texts').toContain(HELLO.ka);
    expect(game.texts(), 'texts').not.toContain(LATE.ka.girl);
    expect(game.sounds, 'sounds').toEqual([TRAINER_LATE.ka.girl.key, TRAINER_HELLO.ka.key]);
    expect(game.pushUpButton(), 'a push-up button').toBeUndefined();
    expect(game.counters(), 'counters').toEqual([]);
    expect(turnOf(game.body()), 'degrees from standing').toBe(0);

    game.walk('right');
    expect(game.isHandShown('right'), 'the hand on the way out').toBe(true);
    expect(game.isHandCrossedOut('right'), 'a crossed-out hand').toBe(false);
    game.tapHand('right');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened').toEqual(['clubStreet']);
  });

  it('does no more than a hundred, hears hello once, and starts from 0 after the next knock (TECH-131 AC11)', () => {
    const game = inClub({ late: true });
    const seen = new Set<string>();
    for (let tap = 0; tap < 130; tap += 1) {
      pushUp(game, 1);
      for (const counter of game.counters()) {
        seen.add(counter);
      }
    }
    game.run(PUSH_UP_MS);
    expect(seen.has('99 / 100'), 'the 99th push-up').toBe(true);
    expect(seen.size, 'counts up to 100').toBeLessThanOrEqual(100);
    expect(
      game.sounds.filter((key) => key === TRAINER_HELLO.ka.key),
      'hellos',
    ).toHaveLength(1);

    game.walk('right');
    game.tapHand('right');
    game.run(DOOR_TIME_MS);
    game.approach('left');
    game.tapHand('left');
    game.run(KNOCK_TIME_MS + SPEECH_MS);
    expect(game.counters(), 'after the next knock').toEqual(['0 / 100']);
  });
});
});

describe('push-up-movement', () => {
const FRAME_MS = 20;
// longer than one push-up
const PUSH_UP_MS = 2_000;

// in the square frame in which a person is drawn
const FRAME = 400;
const SOLES_Y = 387;
const HEAD = { x: 200, y: 88, radius: 44 };
const HAND_RADIUS = 13;
const FOOT_WIDTH = 50;
// how far from the floor a hand or a toe may be
const FLOOR_TOLERANCE = 4;

const SIDES: Readonly<Record<Gender, Picture>> = { girl: GIRL_MOVING_SIDE, boy: BOY_MOVING_SIDE };
const STANDING: readonly Picture[] = [GIRL, GIRL_MOVING_FRONT, BOY, BOY_MOVING_FRONT];
const AGES = [3, 8, 30];
const ENDS: readonly End[] = ['left', 'right'];
const FACES: readonly { readonly gender: Gender; readonly age: number; readonly pictures: readonly Picture[] }[] = [
  { gender: 'girl', age: 3, pictures: [AGE_CHEEKS, AGE_SMILE] },
  { gender: 'boy', age: 8, pictures: [AGE_SMILE] },
  { gender: 'boy', age: 20, pictures: [BOY_STUBBLE] },
  { gender: 'boy', age: 50, pictures: [BOY_BEARD, AGE_LAUGH_LINES] },
  { gender: 'girl', age: 50, pictures: [AGE_LAUGH_LINES] },
];

type Options = { readonly player?: Partial<Character>; readonly size?: WindowSize };

function lateInClub({ player, size }: Options = {}): FakeGame {
  return new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true, late: true }, { clock: clockAt('tuesday', 11), player, size });
}

// each frame of a push-up, and some after it
function everyFrame(game: FakeGame, check: () => void): void {
  for (let passed = 0; passed < PUSH_UP_MS; passed += FRAME_MS) {
    game.run(FRAME_MS);
    check();
  }
}

// how often the character goes down, and whether it has stopped
function descents(game: FakeGame): { readonly count: number; readonly atRest: boolean } {
  const heights: number[] = [];
  everyFrame(game, () => heights.push(game.bodyMiddle().y));
  const middle = (Math.min(...heights) + Math.max(...heights)) / 2;
  const count = heights.filter((y, index) => y > middle && (heights[index - 1] ?? Number.POSITIVE_INFINITY) <= middle).length;
  const last = heights.slice(-20);
  return { count, atRest: Math.max(...last) - Math.min(...last) <= TOLERANCE };
}

// a point of the frame of a turned drawing, in the window
function inWindow({ x, y, angle }: Shown, scale: number, point: Point): Point {
  const turn = (angle * Math.PI) / 180;
  return {
    x: x + scale * (point.x * Math.cos(turn) - point.y * Math.sin(turn)),
    y: y + scale * (point.x * Math.sin(turn) + point.y * Math.cos(turn)),
  };
}

// the round tips of the hands and the tips of the toes, as the character is drawn now; a limb drawing has no picture
type Limbs = { readonly hands: () => readonly Point[]; readonly toes: () => readonly Point[] };

function watchLimbs(game: FakeGame): Limbs {
  const drawings = game
    .shown()
    .filter(({ kind }) => kind === 'graphics')
    .map((shown) => {
      const hands: Point[] = [];
      const toes: Point[] = [];
      const methods = shown as unknown as Record<string, (...args: number[]) => object>;
      const { clear, setDepth } = methods;
      if (clear === undefined || setDepth === undefined) {
        throw new Error('a drawing of the fake game has no clear or setDepth');
      }
      const self = setDepth(shown.depth);
      Object.assign(methods, {
        clear: () => {
          hands.length = 0;
          toes.length = 0;
          return clear();
        },
        fillCircle: (x: number, y: number, radius: number) => {
          if (radius === HAND_RADIUS) {
            hands.push({ x, y });
          }
          return self;
        },
        fillEllipse: (x: number, y: number, width: number) => {
          if (width === FOOT_WIDTH) {
            toes.push({ x: x + width / 2, y });
          }
          return self;
        },
      });
      return { shown, hands, toes };
    });
  const placed = (part: 'hands' | 'toes'): readonly Point[] =>
    drawings.flatMap((drawing) => drawing[part].map((point) => inWindow(drawing.shown, drawing.shown.displayWidth, point)));
  return { hands: () => placed('hands'), toes: () => placed('toes') };
}

function sideBody(game: FakeGame, gender: Gender, label: string): Shown {
  const [body] = game.pictures(SIDES[gender]);
  expect(body, `${label}: the side picture of the character`).toBeDefined();
  expect(
    STANDING.flatMap((picture) => game.pictures(picture)),
    `${label}: pictures of a standing character`,
  ).toEqual([]);
  return body as Shown;
}

// how far a picture of the face is from its place over the body, along the frame of the person
function faceShift(body: Shown, face: Shown): Point {
  const turn = (body.angle * Math.PI) / 180;
  const right = face.x - body.x;
  const down = face.y - body.y;
  const unit = body.displayWidth / FRAME;
  return { x: (right * Math.cos(turn) + down * Math.sin(turn)) / unit, y: (down * Math.cos(turn) - right * Math.sin(turn)) / unit };
}

function faceOf(game: FakeGame, picture: Picture, label: string): Shown {
  const [face] = game.pictures(picture);
  expect(face, `${label}: ${picture.key}`).toBeDefined();
  return face as Shown;
}

describe('the character in the push-ups', () => {
  it('goes down once for each tap and then stops (TECH-131 AC9)', () => {
    const game = lateInClub();
    for (let tap = 1; tap <= 3; tap += 1) {
      game.tapPushUp();
      expect(descents(game), `after tap ${tap}`).toEqual({ count: 1, atRest: true });
    }
    everyFrame(game, () => undefined);
    expect(descents(game).count, 'with no more taps').toBe(0);
  });

  it('stops after the last of many fast taps (TECH-131 AC9)', () => {
    const game = lateInClub();
    for (let tap = 0; tap < 20; tap += 1) {
      game.tapPushUp();
      game.run(FRAME_MS);
    }
    everyFrame(game, () => undefined);
    expect(descents(game), 'after the taps').toEqual({ count: 0, atRest: true });
  });

  it('stays on its place while an arrow is held, also during a push-up (TECH-131 AC9)', () => {
    const game = lateInClub();
    const { width } = IPAD_LANDSCAPE;
    // in the middle of the room nothing but the push-ups stops a walk
    for (let step = 0; step < 500 && game.bodyMiddle().x > 0.36 * width; step += 1) {
      game.holdButton('left', FRAME_MS);
    }
    expect(game.bodyMiddle().x, 'in the middle of the room').toBeGreaterThan(0.3 * width);
    game.tapPushUp();
    expect(descents(game).atRest, 'at rest').toBe(true);
    const place = game.bodyMiddle();

    for (const [button, ms] of [['left', 400], ['right', 400], ['up', 100]] satisfies [ButtonName, number][]) {
      for (const isMoving of [false, true]) {
        if (isMoving) {
          game.tapPushUp();
        }
        game.holdButton(button, ms);
        const { x, y } = game.bodyMiddle();
        if (!isMoving) {
          expect(Math.hypot(x - place.x, y - place.y), `the way while "${button}" is held`).toBeLessThanOrEqual(TOLERANCE);
        }
        game.run(PUSH_UP_MS);
        const rested = game.bodyMiddle();
        expect(Math.hypot(rested.x - place.x, rested.y - place.y), `the way after "${button}", in a push-up: ${isMoving}`).toBeLessThanOrEqual(TOLERANCE);
      }
    }
  });

  it('lies on its hands and toes on the floor, in the side picture, in every window and at every age (TECH-131 AC9)', () => {
    for (const size of EVERY_WINDOW) {
      for (const age of AGES) {
        const label = `age ${age} in ${size.width}x${size.height}`;
        const game = lateInClub({ player: { age }, size });
        const standing = game.body();
        const unit = standing.displayHeight / FRAME;
        const floor = standing.y + SOLES_Y * unit;
        const limbs = watchLimbs(game);
        game.tapPushUp();

        everyFrame(game, () => {
          sideBody(game, 'girl', label);
          const hands = limbs.hands();
          const toes = limbs.toes();
          expect([hands.length, toes.length], `${label}: hands and feet`).toEqual([2, 2]);
          for (const { y } of hands) {
            expect(Math.abs(y + HAND_RADIUS * unit - floor), `${label}: from a hand to the floor`).toBeLessThanOrEqual(FLOOR_TOLERANCE * unit);
          }
          for (const { y } of toes) {
            expect(Math.abs(y - floor), `${label}: from the toes to the floor`).toBeLessThanOrEqual(FLOOR_TOLERANCE * unit);
          }
        });
      }
    }
  });

  it('stays inside every window, wherever it stood before (TECH-131 AC9)', () => {
    for (const size of EVERY_WINDOW) {
      for (const age of AGES) {
        for (const end of ENDS) {
          const label = `age ${age} at the ${end} end in ${size.width}x${size.height}`;
          const game = lateInClub({ player: { age }, size });
          game.walk(end);
          const limbs = watchLimbs(game);
          game.tapPushUp();

          everyFrame(game, () => {
            const body = sideBody(game, 'girl', label);
            const unit = body.displayWidth / FRAME;
            const head = inWindow(body, unit, HEAD);
            const radius = HEAD.radius * unit;
            const points = [
              { x: head.x - radius, y: head.y - radius },
              { x: head.x + radius, y: head.y + radius },
              ...limbs.hands(),
              ...limbs.toes(),
            ];
            const outside = points.filter(({ x, y }) => x < -TOLERANCE || x > size.width + TOLERANCE || y < -TOLERANCE || y > size.height + TOLERANCE);
            expect(outside, `${label}: points of the body outside the window`).toEqual([]);
          });
        }
      }
    }
  });

  it('keeps its face on its head, as on a walk to the right (TECH-131 AC9)', () => {
    for (const { gender, age, pictures } of FACES) {
      const label = `${gender}, age ${age}`;
      const game = lateInClub({ player: { gender, age } });
      game.holdButton('right', 5 * FRAME_MS);
      const walking = sideBody(game, gender, `${label}, on a walk`);
      const places = new Map(pictures.map((picture) => [picture, faceShift(walking, faceOf(game, picture, label))]));
      game.run(FRAME_MS);
      game.tapPushUp();

      everyFrame(game, () => {
        const body = sideBody(game, gender, label);
        for (const [picture, { x, y }] of places) {
          const face = faceOf(game, picture, label);
          const lying = faceShift(body, face);
          expect(Math.hypot(lying.x - x, lying.y - y), `${label}: ${picture.key} from its place on the head`).toBeLessThanOrEqual(TOLERANCE);
          expect(face.angle, `${label}: the turn of ${picture.key}`).toBeCloseTo(body.angle, 3);
        }
      });
    }
  });
});
});

describe('club-emblem', () => {
const DOOR_TIME_MS = 1_000;

function onClubStreet(clock: GameClock, size?: WindowSize): FakeGame {
  return new FakeGame({ room: 'clubStreet', from: 'universityStreet', kimonoOn: true }, { clock, size });
}

// round, over the top half of the club door, clear of the clock and the settings button
function expectEmblemOverDoor(game: FakeGame, label: string): Box {
  game.approach('left');
  game.run(20);
  const emblems = game.pictures(EMBLEM).map(boxOf);
  expect(emblems, `${label}: emblems`).toHaveLength(1);
  const [emblem] = emblems as [Box];
  const { width, height } = game.window;
  const door = game.doorAt('left');
  const radius = emblem.width / 2;
  const middle = { x: emblem.left + radius, y: emblem.top + emblem.height / 2 };
  expect(emblem.height, `${label}: as high as wide`).toBeCloseTo(emblem.width, 1);
  expect(emblem.width, `${label}: wide enough to see`).toBeGreaterThanOrEqual(0.4 * door.width);
  expect(Math.abs(middle.x - (door.left + door.width / 2)), `${label}: from the middle of the door`).toBeLessThanOrEqual(door.width / 4);
  expect(middle.y, `${label}: in the top half of the door`).toBeLessThanOrEqual(door.top + door.height / 2);
  expect(emblem.left >= -TOLERANCE && emblem.left + emblem.width <= width + TOLERANCE && emblem.top + emblem.height <= height, `${label}: whole`).toBe(true);
  expect(emblem.top, `${label}: under the clock`).toBeGreaterThanOrEqual(clockStripHeight(width, height) - TOLERANCE);
  const { settings } = buttonLayout(width, height);
  expect(Math.hypot(middle.x - settings.x, middle.y - settings.y), `${label}: clear of the settings button`).toBeGreaterThanOrEqual(
    radius + settings.radius - TOLERANCE,
  );
  return emblem;
}

describe('the emblem outside the club', () => {
  it('hangs over the open door, the closed door and the barred door, behind the character (TECH-136 AC1)', () => {
    for (const { clock, door, label } of [
      { clock: clockAt('tuesday', 8), door: CLUB_DOOR_OPEN, label: 'open' },
      { clock: clockAt('tuesday', 11), door: CLUB_DOOR, label: 'closed' },
      { clock: clockAt('wednesday', 11), door: CLUB_DOOR, label: 'barred' },
    ]) {
      const game = onClubStreet(clock);
      expectEmblemOverDoor(game, label);
      const shown = game.shown();
      const orderOf = (picture: typeof door): number => shown.findIndex((other) => game.pictures(picture).includes(other));
      expect(orderOf(EMBLEM), `${label}: in front of the door`).toBeGreaterThan(orderOf(door));
      // the character stands in its kimono, in side view
      expect(orderOf(EMBLEM), `${label}: behind the character`).toBeLessThan(orderOf(GIRL_MOVING_SIDE));
    }
  });

  it('is whole and under the clock in every window, also after a change of the window (TECH-136 AC1)', () => {
    const resized = onClubStreet(clockAt('tuesday', 8), { width: 0, height: 0 });
    for (const size of [{ width: 800, height: 600 }, ...EVERY_WINDOW]) {
      resized.resize(size);
      for (const game of [onClubStreet(clockAt('tuesday', 8), size), resized]) {
        expectEmblemOverDoor(game, `${size.width}x${size.height}`);
      }
    }
  });

  it('lets a tap through to the door (TECH-136 AC1)', () => {
    const game = onClubStreet(clockAt('tuesday', 8));
    game.approach('left');
    const { left, top, width, height } = expectEmblemOverDoor(game, 'at the door');
    game.tap({ x: left + width / 2, y: top + height / 2 });
    game.run(DOOR_TIME_MS);
    expect(game.room, 'behind the door').toBe('club');
  });
});
});

describe('club-warm-up', () => {
const CODES = ['ka', 'ru', 'uk', 'en'] as const;
const KIMONOS = [GIRL_GI, GIRL_GI_MOVING_FRONT, GIRL_GI_MOVING_SIDE, BOY_GI, BOY_GI_MOVING_FRONT, BOY_GI_MOVING_SIDE];
const FRAME_MS = 20;
const DOOR_TIME_MS = 1_000;
const PUSH_UP_MS = 3_000;

// in the frame of a person: the head, and the trunk
const HEAD = { x: 200, y: 88, radius: 44 };
const TRUNK: readonly Point[] = [
  { x: 150, y: 154 },
  { x: 250, y: 154 },
  { x: 150, y: 262 },
  { x: 250, y: 262 },
];
const SOLES: Point = { x: 200, y: 387 };

type Sample = { readonly soles: Point; readonly angle: number };

// every person through the whole warm-up, from the moment it is seen
function watchEverybody(game: FakeGame): readonly (readonly Sample[])[] {
  const paths = new Map<Shown, Sample[]>();
  runWarmUp(game, () => {
    for (const person of people(game)) {
      const path = paths.get(person) ?? [];
      paths.set(person, path);
      path.push({ soles: inWindow(person, SOLES), angle: person.angle });
    }
  });
  return [...paths.values()];
}

function pushUp(game: FakeGame, times: number): void {
  for (let tap = 0; tap < times; tap += 1) {
    game.tapPushUp();
    game.run(FRAME_MS);
  }
}

function playerOf(game: Pick<FakeGame, 'pictures'>): Shown {
  const [player] = people(game);
  expect(player, 'the character of the player').toBeDefined();
  return player as Shown;
}

function middleX(person: Shown): number {
  return inWindow(person, { x: 200, y: 200 }).x;
}

// the parts of the people that are not in the window, also without a place at all
function outside(game: FakeGame): readonly string[] {
  const { width, height } = game.window;
  const isInside = ({ x, y }: Point): boolean => x >= -TOLERANCE && x <= width + TOLERANCE && y >= -TOLERANCE && y <= height + TOLERANCE;
  return people(game).flatMap((person) => {
    const head = inWindow(person, HEAD);
    const radius = (HEAD.radius * person.displayWidth) / 400;
    const points = [
      { x: head.x - radius, y: head.y - radius },
      { x: head.x + radius, y: head.y + radius },
      ...TRUNK.map((point) => inWindow(person, point)),
      ...(person.angle === 0 ? [inWindow(person, SOLES)] : []),
    ];
    return points.filter((point) => !isInside(point)).map(({ x, y }) => `${person.key} at ${x}, ${y} in ${width}x${height}`);
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the other people in the club', () => {
  it('come in after the hello one by one at the door, in kimonos, onto the mats (TECH-136 AC2)', () => {
    const game = comeIn();
    const { width, height } = game.window;
    const here = new Set(people(game));
    const comeInAt: number[] = [];
    const wentLeft = new Map<Shown, number>();
    const perFrame: number[] = [];
    const offMats: string[] = [];
    runWarmUp(game, () => {
      const arrived = people(game).filter((person) => !here.has(person));
      perFrame.push(arrived.length);
      for (const person of arrived) {
        here.add(person);
        comeInAt.push(middleX(person));
        wentLeft.set(person, middleX(person));
      }
      for (const person of people(game)) {
        if (person.angle === 0 && inWindow(person, SOLES).y < (height * FLOOR_TOP) / ROOM_HEIGHT) {
          offMats.push(person.key);
        }
      }
    });

    expect(here.size, 'people in the club').toBe(EVERYBODY);
    expect(Math.max(...perFrame), 'people who come in at one moment').toBe(1);
    expect(Math.min(...comeInAt), 'where they come in').toBeGreaterThan(width / 2);
    expect(offMats, 'people off the mats').toEqual([]);
    for (const [person, x] of wentLeft) {
      expect(middleX(person), 'from the door onto the mats').toBeLessThan(x - 20);
    }
    expect(KIMONOS.flatMap((picture) => game.pictures(picture)), 'kimonos').toHaveLength(EVERYBODY);
  });

  it('run in a circle and roll there and back, with the player (TECH-136 AC3, AC4, AC5)', () => {
    const paths = watchEverybody(comeIn());
    expect(paths, 'people').toHaveLength(EVERYBODY);
    for (const [index, path] of paths.entries()) {
      const firstRoll = path.findIndex(({ angle }) => angle !== 0);
      expect(firstRoll, `person ${index}: rolls`).toBeGreaterThan(0);
      expect(Math.abs(roundsOf(path.slice(0, firstRoll).map(({ soles }) => soles))), `person ${index}: rounds`).toBeGreaterThan(1.5);

      const turns = path.map(({ angle }, at) => Math.round((1_000 * turnBetween(path[at - 1]?.angle ?? angle, angle, 360)) / 360) / 1_000);
      const forward = turns.filter((turn) => turn > 0).reduce((sum, turn) => sum + turn, 0);
      const back = turns.filter((turn) => turn < 0).reduce((sum, turn) => sum + turn, 0);
      expect([Math.round(forward), Math.round(back)], `person ${index}: turns forward and back`).toEqual([2, -2]);
      const firstForward = turns.findIndex((turn) => turn > 0);
      const firstBack = turns.findIndex((turn) => turn < 0);
      const lastForward = turns.map((turn) => turn > 0).lastIndexOf(true);
      expect(firstBack, `person ${index}: back after forward`).toBeGreaterThan(lastForward);
      const start = path[firstForward]?.soles.x ?? Number.NaN;
      const turned = path[firstBack - 1]?.soles.x ?? Number.NaN;
      const end = path.at(-1)?.soles.x ?? Number.NaN;
      expect(turned, `person ${index}: to the right`).toBeGreaterThan(start + 50);
      expect(end, `person ${index}: back to the left`).toBeLessThan(turned - 50);
    }
  });

  it('come only after the hundred push-ups of a late player (TECH-136 AC8)', () => {
    const game = comeIn({ late: true });
    game.run(10_000);
    pushUp(game, 99);
    game.run(PUSH_UP_MS);
    expect(people(game), 'people before the last push-up').toHaveLength(1);

    pushUp(game, 1);
    runWarmUp(game);
    expect(people(game), 'people after the last push-up').toHaveLength(EVERYBODY);
    expect(game.texts(), 'texts').toContain(START_TRAINING.ka);
  });

  it('come once also when the late player taps on past the hundredth push-up (TECH-136 AC8)', () => {
    const game = comeIn({ late: true });
    let most = 1;
    pushUp(game, 130);
    runWarmUp(game, () => {
      most = Math.max(most, people(game).length);
    });
    expect(most, 'most people at one time').toBe(EVERYBODY);
    expect(
      game.sounds.filter((key) => key === TRAINER_HELLO.ka.key),
      'hellos',
    ).toHaveLength(1);
  });

  it('come again on the next visit (TECH-136 AC11)', () => {
    const game = comeIn();
    runWarmUp(game);
    expect(people(game), 'people on the first visit').toHaveLength(EVERYBODY);

    game.walk('right');
    game.tapHand('right');
    game.run(DOOR_TIME_MS);
    expect(game.room, 'behind the way out').toBe('clubStreet');
    expect(people(game), 'people on the street').toHaveLength(1);
    game.approach('left');
    game.tapHand('left');
    for (let frame = 0; frame < 100 && game.room !== 'club'; frame += 1) {
      game.run(FRAME_MS);
    }
    expect(game.room, 'the second club entry completed').toBe('club');
    expect(people(game).length, 'people at the start of the second visit').toBeLessThan(EVERYBODY);
    expect(game.texts(), 'texts at the start of the second visit').not.toContain(START_TRAINING.ka);

    runWarmUp(game);
    expect(people(game), 'people on the second visit').toHaveLength(EVERYBODY);
    expect(
      game.sounds.filter((key) => key === TRAINER_START.ka.key),
      'starts of a training',
    ).toHaveLength(2);
  });
});

describe('the start of the training', () => {
  it('is said once in each language, and the people stay (TECH-136 AC6)', () => {
    for (const language of CODES) {
      vi.stubGlobal('localStorage', { getItem: (key: string) => (key === 'gladius.language' ? language : null), setItem: () => undefined });
      const game = comeIn();
      runWarmUp(game);
      game.run(3_000);
      expect(game.texts(), `${language}: texts`).toContain(START_TRAINING[language]);
      expect(game.sounds, `${language}: sounds`).toEqual([TRAINER_HELLO[language].key, TRAINER_START[language].key]);
      expect(people(game), `${language}: people`).toHaveLength(EVERYBODY);
    }
  });

  it('shows also when no sound was loaded (TECH-136 AC6)', () => {
    const game = comeIn({ hasSounds: false });
    runWarmUp(game);
    expect(game.texts(), 'texts').toContain(START_TRAINING.ka);
  });
});

describe('the player in the warm-up', () => {
  it('cannot walk or jump before the training starts, and then can; the settings button works (TECH-136 AC7)', () => {
    const quiet = comeInWithSettings();
    const busy = comeInWithSettings();
    const quietPlayer = playerOf(quiet);
    const busyPlayer = playerOf(busy);
    const buttons: readonly ButtonName[] = ['left', 'up', 'right', 'up'];
    for (let hold = 0; hold < 400 && !isTrainingStarted(quiet); hold += 1) {
      busy.holdButton(buttons[hold % buttons.length] ?? 'left', 300);
      quiet.run(300);
      if (!isTrainingStarted(quiet)) {
        const way = Math.hypot(busyPlayer.x - quietPlayer.x, busyPlayer.y - quietPlayer.y);
        expect(way, `the way by the buttons, ${hold * 300} ms after the hello`).toBeLessThanOrEqual(TOLERANCE);
      }
      if (hold === 5) {
        const before = { x: busyPlayer.x, y: busyPlayer.y, time: busy.clock.totalMs() };
        busy.tap(buttonLayout(busy.window.width, busy.window.height).settings);
        expect(busy.current(), 'the actual character editor').toBe(CHARACTER_SETUP_SCENE_KEY);
        busy.run(3_000);
        expect({ x: busyPlayer.x, y: busyPlayer.y, time: busy.clock.totalMs() }, 'paused in settings').toEqual(before);
        busy.words(TEXTS.ka.ready);
        expect(busy.current(), 'back in the same training scene').toBe('training');
      }
    }
    expect(isTrainingStarted(busy), 'the start of the training').toBe(true);
    expect(busy.transitions, 'the settings button').toContain(`launch:${CHARACTER_SETUP_SCENE_KEY}`);
    expect(busy.launches, 'in-game return mode').toEqual([{ key: CHARACTER_SETUP_SCENE_KEY, data: { resumeTraining: true } }]);

    busy.run(1_000);
    const before = middleX(busyPlayer);
    busy.holdButton('right', 400);
    const right = middleX(busyPlayer);
    busy.holdButton('left', 400);
    expect(right, 'after the right arrow').toBeGreaterThan(before + 20);
    expect(middleX(busyPlayer), 'after the left arrow').toBeLessThan(right - 20);
    busy.run(FRAME_MS);
    const floor = busyPlayer.y;
    busy.holdButton('up', 200);
    expect(busyPlayer.y, 'in a jump').toBeLessThan(floor - 20);
  });

  it('cannot leave before the training starts: the hand on the door is crossed out (TECH-136 AC7)', () => {
    // a child, who stands right at the door
    const game = comeIn({ late: true, player: { age: 8 } });
    game.walk('right');
    pushUp(game, 100);
    for (let frame = 0; frame < 200 && !game.texts().includes(HELLO_KA); frame += 1) {
      game.run(FRAME_MS);
    }
    expect(game.texts(), 'texts').toContain(HELLO_KA);
    expect(game.isHandShown('right'), 'the hand on the door').toBe(true);
    expect(game.isHandCrossedOut('right'), 'the crossed-out hand').toBe(true);
    game.tapDoor('right');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened in the warm-up').toEqual([]);

    runWarmUp(game);
    game.walk('right');
    expect(game.isHandCrossedOut('right'), 'the crossed-out hand after the warm-up').toBe(false);
    game.tapHand('right');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened after the warm-up').toEqual(['clubStreet']);
  });
});

describe('everybody in the warm-up', () => {
  function expectInside(game: FakeGame, label: string, onFrame: () => void = () => undefined): void {
    const found = new Set<string>();
    let most = 0;
    runWarmUp(
      game,
      () => {
        onFrame();
        most = Math.max(most, people(game).length);
        for (const place of outside(game)) {
          found.add(place);
        }
      },
      100,
    );
    expect(most, `${label}: people`).toBe(EVERYBODY);
    expect([...found].slice(0, 3), `${label}: outside the window`).toEqual([]);
  }

  it('stays inside every window (TECH-136 AC10)', () => {
    for (const size of EVERY_WINDOW) {
      expectInside(comeIn({ size }), `${size.width}x${size.height}`);
    }
  });

  it('stays inside while the iPad turns every 4 seconds, for a player of 3 and of 50 (TECH-136 AC10)', () => {
    for (const age of [3, 50]) {
      const game = comeIn({ player: { age } });
      let frames = 0;
      expectInside(game, `age ${age}`, () => {
        frames += 1;
        if (frames % 40 === 0) {
          game.resize(frames % 80 === 0 ? IPAD_LANDSCAPE : IPAD_PORTRAIT);
          game.run(FRAME_MS);
        }
      });
    }
  });

  it('comes into a window that had no size at the hello (TECH-136 AC10)', () => {
    const game = comeIn({ size: { width: 0, height: 0 } });
    game.run(3_000);
    game.resize(IPAD_PORTRAIT);
    expectInside(game, 'after the window got its size');
  });
});
});

describe('settings-continuity', () => {
type Club = ReturnType<typeof comeInWithSettings>;

function snapshot(nodes: readonly Shown[]) {
  return nodes.map(({ key, x, y, displayWidth, displayHeight, angle }) => ({ key, x, y, displayWidth, displayHeight, angle }));
}

function finishTogether(game: Club, reference: Club): void {
  for (let elapsed = 0; elapsed < 120_000 && !isTrainingStarted(game); elapsed += 40) {
    game.run(40);
    reference.run(40);
    expect(isTrainingStarted(game), 'settings cannot change the completion frame').toBe(isTrainingStarted(reference));
  }
  expect(isTrainingStarted(game)).toBe(true);
  expect(isTrainingStarted(reference)).toBe(true);
}

afterEach(() => {
  hideNotice();
  vi.unstubAllGlobals();
});

describe('TECH-138 integrated warm-up continuation', () => {
  it('retains the same course and classmates through both settings screens before and during rolls', () => {
    const reference = comeInWithSettings('en');
    const game = comeInWithSettings('en');
    game.run(8_000);
    reference.run(8_000);
    expect(game.bodies()).toHaveLength(5);
    expect(game.bodies().every(({ angle }) => angle === 0)).toBe(true);

    for (const duringRolls of [false, true]) {
      if (duringRolls) {
        for (let elapsed = 0; elapsed < 60_000 && !game.bodies().some(({ angle }) => angle !== 0); elapsed += 40) {
          game.run(40);
          reference.run(40);
        }
        expect(game.bodies().some(({ angle }) => angle !== 0), 'a real roll is in progress').toBe(true);
      }
      for (const entry of ['gameSettings', 'settings'] as const) {
        const people = game.bodies();
        const before = snapshot(people);
        const time = game.clock.totalMs();
        game.button('left');
        expect(game.noticeWords()).toEqual([TEXTS.en.notices.finishWarmUp]);
        game.button(entry);
        expect(game.current()).toBe(entry === 'settings' ? 'character-setup' : 'game-settings');
        expect(game.noticeWords(), 'screen entry clears the refusal notice').toEqual([]);
        game.run(12_000);
        expect(game.clock.totalMs()).toBe(time);
        expect(snapshot(game.bodies()), 'no warm-up time passes in settings').toEqual(before);
        game.words(entry === 'settings' ? TEXTS.en.ready : TEXTS.en.back);
        expect(game.current()).toBe('training');
        expect(game.noticeWords()).toEqual([]);
        expect(game.bodies()).toHaveLength(people.length);
        for (const person of people) expect(game.bodies().includes(person), 'the existing people are retained').toBe(true);
        expect(snapshot(game.bodies())).toEqual(before);
        game.run(360);
        reference.run(360);
        expect(snapshot(game.bodies()), 'resume matches the uninterrupted course').toEqual(snapshot(reference.bodies()));
        expect(game.clock.totalMs()).toBe(reference.clock.totalMs());
      }
    }

    finishTogether(game, reference);
    expect(snapshot(game.bodies())).toEqual(snapshot(reference.bodies()));
    expect(game.bodies()).toHaveLength(5);
    expect(game.effects.filter((key) => key === TRAINER_HELLO.en.key)).toHaveLength(1);
    expect(game.effects.filter((key) => key === TRAINER_START.en.key)).toHaveLength(1);
    expect(game.transitions.filter((event) => event === 'sleep:training')).toHaveLength(4);
    expect(game.transitions.filter((event) => event === 'wake:training')).toHaveLength(4);
  });

  it('rejects invalid drafts with real-time notices and applies valid edits without replacing classmates or elapsed warm-up', () => {
    const reference = comeInWithSettings('en');
    const referencePlayer = reference.bodies()[0] ?? expect.fail('missing reference player');
    const game = comeInWithSettings('en');
    const player = game.bodies()[0] ?? expect.fail('missing player');
    game.run(8_000);
    reference.run(8_000);
    const classmates = game.bodies().filter((person) => person !== player);
    const referenceClassmates = reference.bodies().filter((person) => person !== referencePlayer);
    expect(classmates).toHaveLength(4);
    const before = snapshot(game.bodies());
    const character = game.character();
    const time = game.clock.totalMs();
    game.button('up');
    expect(game.noticeWords()).toEqual([TEXTS.en.notices.finishWarmUp]);
    game.button('settings');
    expect(game.noticeWords()).toEqual([]);
    game.field(0, '   ');
    game.words(TEXTS.en.ready);
    expect(game.current()).toBe('character-setup');
    expect(game.character()).toBe(character);
    expect(game.noticeWords()).toEqual([TEXTS.en.notices.missingName]);
    game.run(4_999);
    expect(game.noticeWords()).toEqual([TEXTS.en.notices.missingName]);
    game.run(1);
    expect(game.noticeWords(), 'notice expiry uses real time while gameplay pauses').toEqual([]);
    expect(game.clock.totalMs()).toBe(time);
    expect(snapshot(game.bodies())).toEqual(before);
    game.words(TEXTS.en.ready);
    expect(game.noticeWords()).toEqual([TEXTS.en.notices.missingName]);
    expect(game.character()).toBe(character);
    game.field(0, 'Updated Nika');
    expect(game.noticeWords(), 'editing clears the missing-answer notice').toEqual([]);
    game.picture(BOY.key);
    game.words(TEXTS.en.ready);
    expect(game.current()).toBe('training');
    expect(game.noticeWords()).toEqual([]);
    expect(game.character()).toMatchObject({ name: 'Updated Nika', gender: 'boy' });
    expect(game.clock.totalMs()).toBe(time);
    for (const classmate of classmates) expect(game.bodies().includes(classmate)).toBe(true);
    expect(snapshot(classmates)).toEqual(snapshot(referenceClassmates));
    const updated = game.bodies().filter((person) => !classmates.includes(person));
    expect(updated).toHaveLength(1);
    expect(updated[0]?.key).toMatch(/^room-boy/);
    game.run(400);
    reference.run(400);
    expect(snapshot(classmates), 'classmate course did not restart after a visual rebuild').toEqual(snapshot(referenceClassmates));
    finishTogether(game, reference);
    expect(game.effects.filter((key) => key === TRAINER_HELLO.en.key)).toHaveLength(1);
    expect(game.effects.filter((key) => key === TRAINER_START.en.key)).toHaveLength(1);
    expect(game.bodies()).toHaveLength(5);
  });
});
});

describe('warm-up-notices', () => {
const PRESS_MS = 40;
const DOOR_MS = 1_000;

beforeEach(clearLog);

describe('warm-up refusal notices', () => {
  it('explains blocked arrows, jump and exit without interrupting the automatic warm-up', () => {
    const game = comeIn();
    const quiet = comeIn();
    const player = game.body();
    const quietPlayer = quiet.body();

    for (const name of ['left', 'right', 'up'] as const) {
      clearLog();
      game.holdButton(name, PRESS_MS);
      quiet.run(PRESS_MS);
      expect(shownNotices(), name).toEqual(['finishWarmUp']);
      expect([player.x, player.y, player.angle], `${name}: only the automatic movement`).toEqual([quietPlayer.x, quietPlayer.y, quietPlayer.angle]);
    }

    clearLog();
    game.tapDoor('right');
    game.run(DOOR_MS);
    quiet.run(DOOR_MS);

    expect([...new Set(shownNotices())], 'the door picture and any visible hand').toEqual(['finishWarmUp']);
    expect(game.room).toBe('club');
    expect(game.opened).toEqual([]);
    expect([player.x, player.y, player.angle], 'the refused exit preserves the warm-up').toEqual([quietPlayer.x, quietPlayer.y, quietPlayer.angle]);
    expect(isTrainingStarted(game)).toBe(false);
  });

  it('restores arrows, jump and exit without a refusal notice after completion', () => {
    const game = comeIn();
    const player = game.body();
    runWarmUp(game);
    expect(isTrainingStarted(game)).toBe(true);
    clearLog();

    const before = player.x;
    game.holdButton('right', 400);
    const right = player.x;
    expect(right).toBeGreaterThan(before + 20);
    game.holdButton('left', 400);
    expect(player.x).toBeLessThan(right - 20);
    const floor = player.y;
    game.holdButton('up', 200);
    expect(player.y).toBeLessThan(floor - 20);

    game.run(DOOR_MS);
    game.walk('right');
    game.tapHand('right');
    game.run(DOOR_MS);

    expect(game.opened).toEqual(['clubStreet']);
    expect(shownNotices()).toEqual([]);
    expect(noticeNow(), 'no notice survives the room change').toBeUndefined();
  });
});
});

describe('warm-up-rotation', () => {
const FRAME_MS = 20;
const LIMIT_MS = 40_000;

describe('warm-up rotation (TECH-136 B1)', () => {
  it('preserves roll progress when the window rotates without elapsed time', () => {
    const game = comeIn({ size: IPAD_PORTRAIT });
    let elapsedMs = 0;
    while (
      elapsedMs < LIMIT_MS &&
      !(people(game).length === 5 && people(game).some(({ angle }) => angle > 90 && angle < 180))
    ) {
      game.run(FRAME_MS);
      elapsedMs += FRAME_MS;
    }
    const participants = people(game);
    const before = participants.map(({ angle }) => angle);
    expect(participants).toHaveLength(5);
    expect(before.some((angle) => angle > 90 && angle < 180), 'a forward roll before rotation').toBe(true);
    expect(isTrainingStarted(game)).toBe(false);

    game.resize(IPAD_LANDSCAPE);

    expect(participants.map(({ angle }) => angle), `roll progress after rotation at ${elapsedMs} ms, with no time advance`).toEqual(before);
  });

  it('keeps everybody standing when the window rotates immediately after completion', () => {
    const game = comeIn({ size: IPAD_PORTRAIT });
    let elapsedMs = 0;
    while (
      elapsedMs < LIMIT_MS &&
      !(isTrainingStarted(game) && people(game).length === 5 && people(game).every(({ angle }) => angle === 0))
    ) {
      game.run(FRAME_MS);
      elapsedMs += FRAME_MS;
    }
    expect(isTrainingStarted(game), 'the completed warm-up').toBe(true);
    expect(people(game).map(({ angle }) => angle), 'everybody standing before rotation').toEqual([0, 0, 0, 0, 0]);

    game.resize(IPAD_LANDSCAPE);

    expect.soft(people(game).map(({ angle }) => angle), `everybody standing immediately after rotation at ${elapsedMs} ms`).toEqual([0, 0, 0, 0, 0]);
    game.run(3_000);
    expect(people(game).map(({ angle }) => angle), 'everybody still standing 3000 ms after rotation').toEqual([0, 0, 0, 0, 0]);
  });
});
});

describe('bjj-scene', () => {
  beforeEach(() => { sceneRuntime.onConstruct = (scene: any) => {
      let manager: object;
      let sound: object;
      Object.defineProperty(scene, 'scene', {
        get: () => manager,
        set: (value: { start: (key: string) => void }) => {
          value.start = (key) => { audio.starts.push(key); };
          manager = value;
        },
      });
      Object.defineProperty(scene, 'sound', {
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
      });}; });
  afterEach(() => { sceneRuntime.onConstruct = undefined; });
const audio = ({
  starts: [] as string[],
  stopped: [] as string[],
  globalStops: [] as string[],
  background: new Set<string>(),
  voices: [] as { key: string; isPlaying: boolean; finish: () => void; stop: () => void }[],
});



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
    if (text.kind !== 'text' || text.depth !== 4 || text.text.trim() === '') return false;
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
    const preparationFrameMs = 100;
    for (const language of ['en', 'ka', 'ru', 'uk'] as const) {
      const game = inClub(language);
      expect(commands(game)).toHaveLength(0);
      const prepared = () => commands(game).length === 1;
      for (let elapsedMs = 0; elapsedMs < PREPARATION_TIMEOUT_MS && !prepared(); elapsedMs += preparationFrameMs) {
        for (const voice of [...audio.voices]) voice.finish();
        game.run(preparationFrameMs, preparationFrameMs);
      }
      expect(prepared(), 'the requested business state must become observable').toBe(true);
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
});

describe('high-five-eligibility', () => {
function until(game: FakeGame, reached: () => boolean): void {
  for (let ms = 0; ms < 120_000 && !reached(); ms += 100) game.run(100);
  expect(reached(), 'the complete requested activity state must be reached').toBe(true);
}

function tapCommand(game: FakeGame, words: string): void {
  const label = game.shown().find((shown) => shown.kind === 'text' && shown.text === words);
  assert(label !== undefined, `the ${words} command must be present`);
  const box = boxOf(label);
  game.tap({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
}

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('club high-five eligibility', () => {
  it('suppresses either busy participant and restores working actions after preparation and practice without losing progress (TECH-129 B10)', () => {
    const meeting = new FakeMeeting();
    const transport: Meeting = meeting;
    const publish = vi.spyOn(transport, 'here');
    meetIn(transport);
    const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, {
      clock: clockAt('tuesday', 9), hasSounds: false, player: { age: 30 },
    });
    const initial = meeting.sent.at(-1);
    assert(initial !== undefined);
    meeting.players = [{ ...BOY_PLAYER, x: initial.character.x }];
    game.run(100);
    otherBody(game);
    expect(publish.mock.calls.at(-1)?.[2], 'warm-up must publish unavailability separately from appearance').toBe(true);
    expect(otherHands(game), 'no local offer during warm-up').toEqual([]);
    meeting.comingFives = [BOY_PLAYER.id];
    game.run(100);
    expect(meeting.given).toEqual([]);
    expect(game.pictures(STAR)).toEqual([]);
    expect(game.texts(), 'refused attempts must not skip preparation').not.toContain('Practice');

    until(game, () => game.texts().includes('Practice') && publish.mock.calls.at(-1)?.[2] === false);
    const prepared = meeting.sent.at(-1);
    assert(prepared !== undefined);
    meeting.players = [{ ...BOY_PLAYER, x: prepared.character.x, busy: true }];
    game.run(100);
    otherBody(game);
    expect(otherHands(game), 'a locally free player must not offer an unavailable remote peer a hand').toEqual([]);
    meeting.comingFives = [BOY_PLAYER.id];
    game.run(100);
    expect(meeting.given).toEqual([]);
    expect(game.pictures(STAR)).toEqual([]);

    meeting.players = [{ ...BOY_PLAYER, x: prepared.character.x, busy: false }];
    until(game, () => otherHands(game).length === 1 && publish.mock.calls.at(-1)?.[2] === false);
    const [firstHand] = otherHands(game);
    assert(firstHand !== undefined);
    game.tap(firstHand);
    expect(meeting.given, 'working local action after preparation').toEqual([BOY_PLAYER.id]);
    expect(game.pictures(STAR).length).toBeGreaterThan(0);
    game.run(1_400);
    expect(game.pictures(STAR)).toEqual([]);

    tapCommand(game, 'Practice');
    game.run(1_800);
    expect(publish.mock.calls.at(-1)?.[2], 'active practice must publish unavailability').toBe(true);
    expect(otherHands(game), 'no local offer during demonstration').toEqual([]);
    meeting.comingFives = [BOY_PLAYER.id];
    game.run(100);
    expect(meeting.given).toEqual([BOY_PLAYER.id]);
    expect(game.pictures(STAR)).toEqual([]);

    until(game, () => game.texts().includes('Frame') && game.texts().some((words) => words.includes('0 / 3')));
    tapCommand(game, 'Frame');
    until(game, () => game.texts().some((words) => words.includes('1 / 3')) && game.texts().includes('Hip escape'));
    expect(publish.mock.calls.at(-1)?.[2]).toBe(true);
    expect(otherHands(game), 'no local offer while an answer is retained').toEqual([]);
    meeting.comingFives = [BOY_PLAYER.id];
    game.run(100);
    expect(meeting.given).toEqual([BOY_PLAYER.id]);
    expect(game.pictures(STAR)).toEqual([]);
    expect(game.texts(), 'refused interaction must preserve the accepted lesson answer').toEqual(expect.arrayContaining([expect.stringContaining('1 / 3'), 'Hip escape']));

    tapCommand(game, 'Close');
    until(game, () => otherHands(game).length === 1 && publish.mock.calls.at(-1)?.[2] === false && game.texts().includes('Practice'));
    const [lastHand] = otherHands(game);
    assert(lastHand !== undefined);
    game.tap(lastHand);
    expect(meeting.given, 'working local action after practice closes').toEqual([BOY_PLAYER.id, BOY_PLAYER.id]);
    expect(game.pictures(STAR).length).toBeGreaterThan(0);
    expect(game.room).toBe('club');
    expect(game.texts(), 'preparation remains complete').toContain('Practice');
  });
});
});

describe('settings-return', () => {
  beforeEach(() => { sceneRuntime.onConstruct = (scene: any) => {
      runtime.scene = scene;
      let events: object;
      Object.defineProperty(scene, 'events', {
        get: () => events,
        set: (value: { on: (event: string, listener: () => void) => unknown }) => {
          const on = value.on;
          value.on = (event, listener) => {
             if (event === 'wake') runtime.resume = listener;
            return on(event, listener);
          };
          events = value;
        },
      });}; });
  afterEach(() => { sceneRuntime.onConstruct = undefined; });
const runtime = { scene: undefined as unknown, resume: undefined as (() => void) | undefined };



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
    scene.scene.sleep = vi.fn();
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
      character: { x: expect.any(Number), pose: 'stand', gender: 'girl', age: 30, kimono: 'white', belt: 'white' },
    });

    game.tap(buttonLayout(game.window.width, game.window.height).settings);
    expect(launch).toHaveBeenLastCalledWith(CHARACTER_SETUP_SCENE_KEY, { resumeTraining: true });
    expect(meeting.aways, 'settings must retain the public actor without a departure').toBe(0);
    expect(publish.mock.calls.at(-1)?.[2], 'settings keep the last valid public appearance busy').toBe(true);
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
    expect(meeting.sent.at(-1), 'resume must publish only rendering fields, including the selected belt, without names, home, pet or floor').toEqual({
      place: 'club',
      character: { x: expect.any(Number), pose: 'stand', gender: 'boy', age: 50, kimono: 'black', belt: 'grey-white' },
    });
    expect(meeting.aways).toBe(0);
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
    expect(game.pictures(BOY_GI_MOVING_SIDE).length, 'the changed character still wears the kimono').toBeGreaterThan(0);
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
    expect(game.room).toBe('club');
    expect(game.pictures(BOY_GI_MOVING_SIDE).length, 'success preserves the changed kimono').toBeGreaterThan(0);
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
    expect(game.pictures(BOY_GI_MOVING_SIDE).length, 'no-belt still wears the kimono after Close').toBeGreaterThan(0);
    expect(game.pictures(WORN_BELT_GREY_WHITE)).toEqual([]);
    expect(game.pictures(WORN_BELT_WHITE)).toEqual([]);
    expect(replace).not.toHaveBeenCalled();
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

  it('refreshes live home-stop exit hands and routes without moving the player or keeping a removed exit', () => {
    const game = comeInWithSettings('en', {
      roomData: { room: 'technicalUniversity', from: 'secondTrain' }, player: { homeStop: 'varketili' }, allowTravel: true,
    });
    game.holdButton('left', 3_000);
    const left = handPlace('leftDoor', game.window.width, game.window.height);
    const hasExitHand = () => game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - left.x, node.y - left.y) < 0.5);
    const center = () => { const body = game.bodies()[0] ?? expect.fail('missing player'); return body.x + body.displayWidth / 2; };
    const stairs = game.pictures(METRO_STAIRS).length;
    const position = center();
    const time = game.clock.totalMs();
    expect(hasExitHand()).toBe(false);
    const changeHome = (before: 'varketili' | 'technicalUniversity' | 'isani', after: 'technicalUniversity' | 'isani') => {
      game.button('settings');
      game.words(TEXTS.en.stations[before], 'pointerup');
      game.words(TEXTS.en.stations[after], 'pointerup');
      game.words(TEXTS.en.ready);
      expect(game.room()).toBe('technicalUniversity');
      expect(center()).toBeCloseTo(position, 6);
      expect(game.clock.totalMs()).toBe(time);
      expect(game.character()).toMatchObject({ homeStop: after });
    };
    changeHome('varketili', 'technicalUniversity');
    expect(hasExitHand()).toBe(true);
    expect(game.pictures(METRO_STAIRS)).toHaveLength(stairs + 1);
    changeHome('technicalUniversity', 'isani');
    expect(hasExitHand()).toBe(false);
    expect(game.pictures(METRO_STAIRS)).toHaveLength(stairs);
    changeHome('isani', 'technicalUniversity');
    expect(hasExitHand()).toBe(true);
    expect(game.transitions.filter((event) => event.startsWith('restart:'))).toEqual([]);
    game.tap(left);
    game.run(1_000);
    expect(game.room(), 'the refreshed exit callback leads to the home street').toBe('street');
    const streetCenter = center();
    const streetTime = game.clock.totalMs();
    for (const [before, after, dogs, school] of [
      ['technicalUniversity', 'samgori', ['bukhanka', 'chernops'], false],
      ['samgori', 'avlabari', [], true],
      ['avlabari', 'libertySquare', ['tatushka'], false],
    ] as const) {
      game.button('settings');
      game.words(TEXTS.en.stations[before], 'pointerup');
      game.words(TEXTS.en.stations[after], 'pointerup');
      game.run(3_000);
      game.words('Done');
      expect(game.room()).toBe('street');
      expect(center()).toBeCloseTo(streetCenter, 6);
      expect(game.clock.totalMs()).toBe(streetTime);
      const population = game.shown().filter((node) => node.kind === 'image' && node.key.includes('street-dog'));
      expect(population).toHaveLength(dogs.length);
      for (const name of dogs) expect(population.filter((node) => node.key.includes(name))).toHaveLength(1);
      expect(game.pictures(SCHOOL_BUILDING)).toHaveLength(school ? 1 : 0);
      const pose = population.map(({ key, x, y }) => ({ key, x, y }));
      game.button('gameSettings');
      game.run(3_000);
      game.words('Back');
      expect(game.shown().filter((node) => node.kind === 'image' && node.key.includes('street-dog')).map(({ key, x, y }) => ({ key, x, y }))).toEqual(pose);
    }
  });

  it('keeps real public presence absent through both settings and publishes only validated appearance on return', () => {
    const meeting = new FakeMeeting();
    const transport: Meeting = meeting;
    const publish = vi.spyOn(transport, 'here');
    meetIn(transport);
    const game = comeInWithSettings('en', { roomData: { room: 'varketiliStreet', from: 'varketili' } });
    game.run(200);
    const initial = meeting.sent.at(-1) ?? expect.fail('missing public presence');
    meeting.players = [{ ...BOY_PLAYER, x: initial.character.x }];
    game.run(200);
    for (const entry of ['gameSettings', 'settings'] as const) {
      const active = game.character();
      const beforeAway = meeting.aways;
      game.button(entry);
      expect(meeting.aways).toBe(beforeAway);
      expect(publish.mock.calls.at(-1)?.[2], 'settings keep the last valid public appearance busy').toBe(true);
      expect(meeting.sent.at(-1)).toEqual(initial);
      const published = publish.mock.calls.length;
      for (const size of [{ width: 820, height: 1180 }, { width: 0, height: 0 }, { width: 1280, height: 720 }]) {
        game.resize(size);
        game.run(1_000);
        expect(publish.mock.calls, 'hidden resize and elapsed time cannot publish').toHaveLength(published);
        expect(meeting.given).toEqual([]);
        expect(game.pictures(STAR)).toEqual([]);
      }
      if (entry === 'settings') {
        game.field(0, '   ');
        game.words('Done');
        game.run(1_000);
        expect(game.current()).toBe('character-setup');
        expect(game.character()).toBe(active);
        expect(publish.mock.calls).toHaveLength(published);
        game.field(0, 'Private changed name');
        game.picture(BOY.key);
      }
      game.words(entry === 'settings' ? 'Done' : 'Back');
      expect(game.current()).toBe('training');
      expect(publish.mock.calls.length).toBeGreaterThan(published);
      expect(publish.mock.calls.at(-1)?.[2]).toBe(false);
      expect(meeting.sent.at(-1)).toEqual({
        place: 'varketiliStreet',
        character: { x: expect.any(Number), pose: 'stand', gender: entry === 'settings' ? 'boy' : 'girl', age: 30, kimono: 'white', belt: 'white' },
      });
    }
  });

  it('retains actual stove progress open furniture and worn clothes through both real settings screens', () => {
    const reference = comeInWithSettings('en', { roomData: { room: 'kitchen', from: 'hall' } });
    const game = comeInWithSettings('en', { roomData: { room: 'kitchen', from: 'hall' } });
    for (const part of ['fridge', 'pasta', 'stove'] as const) { game.useHand(part); reference.useHand(part); }
    game.run(1_000); reference.run(1_000);
    expect(game.pictures(FRIDGE_OPEN)).toHaveLength(1);
    expect(game.pictures(GIRL_GI_MOVING_SIDE)).toHaveLength(1);
    expect(game.pictures(COOKED_PASTA)).toHaveLength(0);
    for (const entry of ['gameSettings', 'settings'] as const) {
      const time = game.clock.totalMs();
      const countdown = [...game.texts()];
      game.button(entry);
      game.run(12_000);
      expect(game.clock.totalMs()).toBe(time);
      expect(game.texts()).toEqual(countdown);
      expect(game.pictures(COOKED_PASTA)).toHaveLength(0);
      game.words(entry === 'settings' ? 'Done' : 'Back');
      expect(game.room()).toBe('kitchen');
      expect(game.pictures(FRIDGE_OPEN)).toHaveLength(1);
      expect(game.pictures(GIRL_GI_MOVING_SIDE)).toHaveLength(1);
      game.run(200); reference.run(200);
      expect(game.texts()).toEqual(reference.texts());
    }
    for (let ms = 0; ms < 30_000 && game.pictures(COOKED_PASTA).length === 0; ms += 40) {
      game.run(40); reference.run(40);
      expect(game.pictures(COOKED_PASTA).length, 'same remaining cooking time').toBe(reference.pictures(COOKED_PASTA).length);
    }
    expect(game.pictures(COOKED_PASTA)).toHaveLength(1);
    expect(game.transitions.filter((event) => event.startsWith('restart:'))).toEqual([]);
  });

  it('retains a return-train ride passengers and carried item through both real settings screens', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const data = { room: 'firstTrainBack', from: 'stationSquare', carried: 'mug' } as const;
    const reference = comeInWithSettings('en', { roomData: data });
    const game = comeInWithSettings('en', { roomData: data });
    for (let ms = 0; ms < 20_000 && game.pictures(TRAIN_DOORS_OPEN).length > 0; ms += 40) { game.run(40); reference.run(40); }
    game.run(1_000); reference.run(1_000);
    expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(0);
    const passengers = PASSENGERS.flatMap((picture) => game.pictures(picture));
    expect(passengers.length).toBeGreaterThanOrEqual(2);
    expect(passengers.length).toBeLessThanOrEqual(3);
    expect(game.pictures(MUG)).toHaveLength(1);
    const walking = () => Object.values(PASSENGER_WALKS).flatMap((picture) => game.pictures(picture));
    const referenceWalking = () => Object.values(PASSENGER_WALKS).flatMap((picture) => reference.pictures(picture));
    for (const entry of ['settings', 'gameSettings'] as const) {
      const time = game.clock.totalMs();
      const sign = [...game.texts()];
      const entrant = walking().map(({ key, x, y }) => ({ key, x, y }));
      game.button(entry);
      game.run(12_000);
      expect(game.clock.totalMs()).toBe(time);
      expect(game.texts()).toEqual(sign);
      expect(walking().map(({ key, x, y }) => ({ key, x, y }))).toEqual(entrant);
      game.words(entry === 'settings' ? 'Done' : 'Back');
      const current = PASSENGERS.flatMap((picture) => game.pictures(picture));
      expect(current).toHaveLength(passengers.length);
      for (const person of passengers) expect(current.includes(person)).toBe(true);
      expect(game.pictures(MUG)).toHaveLength(1);
      expect(game.room()).toBe('firstTrainBack');
      game.run(200); reference.run(200);
      expect(game.texts()).toEqual(reference.texts());
      expect(walking().map(({ key, x, y }) => ({ key, x, y }))).toEqual(referenceWalking().map(({ key, x, y }) => ({ key, x, y })));
    }
    for (let ms = 0; ms < 60_000 && game.pictures(TRAIN_DOORS_OPEN).length === 0; ms += 40) {
      game.run(40); reference.run(40);
      expect(game.pictures(TRAIN_DOORS_OPEN).length, 'same remaining leg time').toBe(reference.pictures(TRAIN_DOORS_OPEN).length);
    }
    expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
    for (let ms = 0; ms < 200 && walking().length === 0; ms += 40) { game.run(40); reference.run(40); }
    expect(walking(), 'a dynamic newcomer enters at the observed stop').toHaveLength(1);
    for (const entry of ['settings', 'gameSettings'] as const) {
      const entrant = walking().map(({ key, x, y }) => ({ key, x, y }));
      const time = game.clock.totalMs();
      game.button(entry);
      game.run(12_000);
      expect(game.clock.totalMs()).toBe(time);
      expect(walking().map(({ key, x, y }) => ({ key, x, y }))).toEqual(entrant);
      game.words(entry === 'settings' ? 'Done' : 'Back');
      game.run(200); reference.run(200);
      expect(walking().map(({ key, x, y }) => ({ key, x, y }))).toEqual(referenceWalking().map(({ key, x, y }) => ({ key, x, y })));
    }
    for (let ms = 0; ms < 15_000 && walking().length > 0; ms += 40) {
      game.run(40); reference.run(40);
      expect(walking().length, 'the same remaining boarding time as uninterrupted play').toBe(referenceWalking().length);
    }
    expect(walking()).toHaveLength(0);
    expect(PASSENGERS.flatMap((picture) => game.pictures(picture))).toHaveLength(4);
    expect(game.transitions.filter((event) => event.startsWith('restart:'))).toEqual([]);
  });
});
});

describe('visit-lifecycle', () => {
  beforeEach(() => { sceneRuntime.onConstruct = (scene: any) => {
      for (const property of ['events', 'scene', 'sound']) {
        let stored: object;
        Object.defineProperty(scene, property, {
          get: () => stored,
          set: (value: object) => { stored = runtime.configure?.(scene, property, value) ?? value; },
        });
      }}; });
  afterEach(() => { sceneRuntime.onConstruct = undefined; });
const runtime = ({ configure: undefined as ((owner: object, property: string, value: object) => object) | undefined });



const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };
type Listener = { readonly event: string; readonly call: () => void; readonly once: boolean };
type Drawn = { readonly kind: string; readonly x: number; readonly y: number; readonly words: string; readonly taps: (() => void)[] };

function chain<T extends object>(target: T): T {
  const self: T = new Proxy(target, { get: (object, key) => key in object ? Reflect.get(object, key) : () => self });
  return self;
}

class Cue {
  isPlaying = false;
  isPaused = false;
  pendingRemove = false;
  private readonly completed: (() => void)[] = [];
  private readonly destroyed: (() => void)[] = [];

  constructor(readonly key: string, private readonly playAsset: () => boolean = () => true) {}
  play(): boolean { this.isPlaying = true; return this.playAsset(); }
  stop(): this { this.isPlaying = false; this.isPaused = false; return this; }
  pause(): this { if (this.isPlaying) { this.isPaused = true; this.isPlaying = false; } return this; }
  resume(): this { if (this.isPaused) { this.isPlaying = true; this.isPaused = false; } return this; }
  once(event: string, callback: () => void, context?: object): this {
    if (event === 'complete') this.completed.push(() => callback.call(context));
    if (event === 'destroy') this.destroyed.push(() => callback.call(context));
    return this;
  }
  complete(): void { this.isPlaying = false; for (const callback of this.completed.splice(0)) callback(); }
  destroy(): void {
    if (this.pendingRemove) return;
    this.stop(); this.pendingRemove = true;
    for (const callback of this.destroyed.splice(0)) callback();
    this.completed.length = 0;
  }
}

class ClubApplication {
  game!: FakeGame;
  training!: TrainingScene;
  stopped = false;
  paused = false;
  readonly cues: Cue[] = [];
  readonly globalAudioCalls: string[] = [];
  readonly background = new Cue('qa-location-music');
  readonly registry = new Map<string, unknown>([[CHARACTER_REGISTRY_KEY, PLAYER]]);
  private managed: Cue[] = [];
  private readonly listeners = new Map<object, Listener[]>();
  private readonly queued: (() => void)[] = [];
  private setup: CharacterSetupScene | undefined;
  private setupData: NonNullable<Parameters<CharacterSetupScene['create']>[0]> = {};
  private drawn: Drawn[] = [];
  private hud: ReturnType<typeof nativeHud> | undefined;

  constructor() {
    runtime.configure = (owner, property, value) => this.configure(owner, property, value);
    this.background.play();
    this.managed.push(this.background);
    this.enterClub();
  }

  private emit(owner: object, event: string): void {
    const listeners = this.listeners.get(owner) ?? [];
    this.listeners.set(owner, listeners.filter((listener) => !listener.once || listener.event !== event));
    for (const listener of listeners.filter((listener) => listener.event === event)) listener.call();
  }

  private configure(owner: object, property: string, value: object): object {
    if (!(owner instanceof TrainingScene) && !(owner instanceof CharacterSetupScene)) return value;
    if (owner instanceof TrainingScene) this.training = owner;
    if (property === 'events') {
      const add = (event: string, call: () => void, once: boolean) => {
        this.listeners.set(owner, [...(this.listeners.get(owner) ?? []), { event, call, once }]);
        return value;
      };
      return Object.assign(value, {
        on: (event: string, call: () => void) => add(event, call, false),
        once: (event: string, call: () => void) => add(event, call, true),
        off: (event: string, call: () => void) => { this.listeners.set(owner, (this.listeners.get(owner) ?? []).filter((listener) => listener.event !== event || listener.call !== call)); return value; },
      });
    }
    if (property === 'scene') {
      const plugin = Object.assign(value, {
        launch: (key: string, data?: object) => { this.queued.push(() => this.openSetup(key, data)); return value; },
        sleep: () => { this.queued.push(() => { this.paused = true; }); return value; },
        start: (key: string, data?: object) => {
          this.queued.push(() => {
            this.emit(owner, 'shutdown');
            if (owner === this.training) this.stopped = true;
            if (key === CHARACTER_SETUP_SCENE_KEY) this.openSetup(key, data);
            else {
              assert.equal(key, TRAINING_SCENE_KEY);
              const room = data !== undefined && 'room' in data ? data.room : undefined;
              assert.equal(room, 'bedroom');
              if (!this.stopped) this.emit(this.training, 'shutdown');
              this.openRoom('bedroom');
            }
          });
          return value;
        },
        wake: (key: string) => {
          this.queued.push(() => { assert.equal(key, TRAINING_SCENE_KEY); this.stopped = false; this.paused = false; this.emit(this.training, 'wake'); });
          return value;
        },
        stop: () => { this.queued.push(() => this.emit(owner, 'shutdown')); return value; },
        setVisible: () => value,
      });
      if (owner instanceof TrainingScene) {
        this.hud = nativeHud(owner, plugin);
        return this.hud.plugin;
      }
      return plugin;
    }
    if (property === 'sound') {
      const addAsset = (value as { add: (key: string) => { play: () => boolean } }).add.bind(value);
      const add = (key: string): Cue => {
        const asset = addAsset(key);
        const cue = new Cue(key, () => asset.play());
        this.cues.push(cue);
        this.managed.push(cue);
        return cue;
      };
      return Object.assign(value, {
        add,
        remove: (cue: Cue) => {
          if (!this.managed.includes(cue)) return false;
          cue.destroy(); this.managed = this.managed.filter((other) => other !== cue); return true;
        },
        play: (key: string) => { const cue = add(key); cue.once('complete', cue.destroy, cue); return cue.play(); },
        get: (key: string) => this.managed.find((cue) => cue.key === key) ?? null,
        getAll: (key?: string) => this.managed.filter((cue) => key === undefined || cue.key === key),
        stopByKey: (key: string) => { for (const cue of this.managed.filter((cue) => cue.key === key)) cue.stop(); },
        ...Object.fromEntries(['stopAll', 'removeAll', 'destroy'].map((method) => [method, () => {
          this.globalAudioCalls.push(method);
          for (const cue of this.managed) cue.destroy();
        }])),
      });
    }
    return value;
  }

  private openRoom(room: 'club' | 'bedroom'): void {
    this.paused = false;
    this.stopped = false;
    this.game = new FakeGame({ room, from: room === 'club' ? 'clubStreet' : undefined, kimonoOn: room === 'club' }, {
      clock: clockAt('tuesday', 9), player: PLAYER,
    });
  }

  enterClub(): void {
    if (this.game !== undefined && !this.stopped) this.emit(this.training, 'shutdown');
    this.openRoom('club');
  }

  private openSetup(key: string, data?: object): void {
    assert.equal(key, CHARACTER_SETUP_SCENE_KEY);
    this.setupData = data ?? {};
    this.drawn = [];
    const draw = (kind: string, x = 0, y = 0, words = ''): object => {
      const item: Drawn = { kind, x, y, words, taps: [] };
      this.drawn.push(item);
      const handle: object = chain({ x, y, width: 0, height: 0, on: (event: string, callback: () => void) => { if (event === 'pointerdown') item.taps.push(callback); return handle; } });
      return handle;
    };
    const setup = this.setup ??= new CharacterSetupScene();
    Object.assign(setup, {
      add: chain({
        rectangle: (x: number, y: number) => draw('rectangle', x, y),
        text: (x: number, y: number, words: string) => draw('text', x, y, words),
        image: (x: number, y: number) => draw('image', x, y),
        circle: (x: number, y: number) => draw('other', x, y),
        container: () => draw('other'),
        dom: (x: number, y: number) => draw('other', x, y),
      }),
      cameras: { main: { setBackgroundColor: () => undefined } },
      scale: chain({ width: 720, height: 1280 }),
      events: chain({}), input: chain({}), tweens: chain({}), scene: chain({}),
      registry: { get: (key: string) => this.registry.get(key), set: (key: string, value: unknown) => this.registry.set(key, value) },
    });
    setup.create(this.setupData);
  }

  done(): void {
    const label = this.drawn.find((item) => item.kind === 'text' && item.words === 'Done');
    assert(label !== undefined, 'the actual setup scene must offer Done');
    const button = this.drawn.find((item) => item.kind === 'rectangle' && item.x === label.x && item.y === label.y && item.taps.length > 0);
    assert(button !== undefined);
    for (const callback of button.taps) callback();
    this.flush();
  }

  private flush(): void { while (this.queued.length > 0) this.queued.shift()?.(); this.hud?.update(); }

  settings(): void { this.game.tap(buttonLayout(this.game.window.width, this.game.window.height).settings); this.flush(); }

  freshSetup(): void { this.openSetup(CHARACTER_SETUP_SCENE_KEY, { resumeTraining: false }); }

  leaveVisit(): void { this.emit(this.training, 'shutdown'); this.stopped = true; }

  step(): void {
    if (!this.paused && !this.stopped) this.game.run(100);
    this.flush();
    this.managed = this.managed.filter((cue) => !cue.pendingRemove);
  }

  until(reached: () => boolean): void {
    for (let ms = 0; ms < 120_000 && !reached(); ms += 100) this.step();
    expect(reached(), 'the requested lifecycle state must be reached').toBe(true);
  }

  tap(words: string): void {
    const command = this.game.shown().find((shown) => shown.kind === 'text' && shown.text === words);
    assert(command !== undefined, `${words} must be available`);
    const { left, top, width, height } = boxOf(command);
    this.game.tap({ x: left + width / 2, y: top + height / 2 });
    this.flush();
  }

  currentStart(): Cue | undefined { return this.cues.filter((cue) => cue.key === TRAINER_START.en.key).at(-1); }
}

beforeEach(() => {
  stubDevice(PLAYER);
  const stored = new Map<string, string>([['gladius.language', 'en']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) });
  saveCharacterDraft(PLAYER);
});

afterEach(() => { runtime.configure = undefined; vi.unstubAllGlobals(); });

describe('consecutive club visit lifecycles', () => {
  it.each([
    'retains the club after lesson settings then ordinary settings reuse retained scene data (B1)',
    'returns to a fresh bedroom after lesson settings then ordinary settings reuse retained scene data (B1)',
  ])('%s', () => {
    const app = new ClubApplication();
    app.until(() => app.currentStart()?.isPlaying === true);
    app.currentStart()?.complete();
    app.until(() => app.game.texts().includes('Practice'));
    app.tap('Practice');
    app.settings();
    expect(app.paused).toBe(true);
    app.done();
    expect(app.stopped).toBe(false);
    expect(app.game.room).toBe('club');
    app.tap('Close');
    const previous = app.game;
    app.settings();
    expect(app.paused).toBe(true);
    expect(app.stopped).toBe(false);
    app.done();
    expect({ room: app.game.room, sameScene: app.game === previous, stopped: app.stopped }).toEqual({ room: 'club', sameScene: true, stopped: false });
    expect({ room: app.game.room, freshScene: app.game !== previous, stopped: app.stopped }).toEqual({ room: 'club', freshScene: false, stopped: false });
    app.freshSetup();
    app.done();
    expect({ room: app.game.room, freshScene: app.game !== previous, stopped: app.stopped }).toEqual({ room: 'bedroom', freshScene: true, stopped: false });
  });

  it('waits for the current trainer-start cue after interruption and destroys only owned cues (B2)', () => {
    const app = new ClubApplication();
    app.until(() => app.currentStart()?.isPlaying === true);
    const first = app.currentStart();
    assert(first !== undefined);
    expect(app.game.texts()).not.toContain('Practice');
    app.settings();
    expect(app.paused).toBe(true);
    expect(app.stopped).toBe(false);
    expect(first.isPaused).toBe(true);
    app.done();
    expect(app.game.room).toBe('club');
    expect(first.isPlaying).toBe(true);
    app.leaveVisit();
    expect(first.pendingRemove, 'real visit exit disposes the old owned cue').toBe(true);
    app.enterClub();
    app.until(() => app.currentStart() !== first && app.currentStart()?.isPlaying === true);
    const current = app.currentStart();
    assert(current !== undefined);
    app.step();
    expect({
      practice: app.game.texts().includes('Practice'), currentPlaying: current.isPlaying,
      interruptedCueDestroyed: first.pendingRemove, backgroundPlaying: app.background.isPlaying, globalAudioCalls: app.globalAudioCalls,
    }).toEqual({ practice: false, currentPlaying: true, interruptedCueDestroyed: true, backgroundPlaying: true, globalAudioCalls: [] });
    current.complete();
    app.until(() => !current.isPlaying && app.game.texts().includes('Practice'));
    app.leaveVisit();
    expect(current.pendingRemove, 'cleanup destroys the owned current cue').toBe(true);
    expect(app.background.isPlaying).toBe(true);
    expect(app.globalAudioCalls).toEqual([]);
  });
});
});

describe('audio-settings-gym', () => {
const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };
const notices: (Notice | undefined)[] = [];
onNotice((notice) => { notices.push(notice); });

class Voice extends EventEmitter {
  isPlaying = false;
  isPaused = false;
  pendingRemove = false;
  constructor(readonly key: string, readonly loop: boolean) { super(); }
  play(): boolean { this.isPlaying = true; this.isPaused = false; return true; }
  pause(): boolean { this.isPaused = this.isPlaying; this.isPlaying = false; return true; }
  resume(): boolean { this.isPlaying = this.isPaused && !this.pendingRemove; this.isPaused = false; return this.isPlaying; }
  stop(): boolean { this.isPlaying = false; this.isPaused = false; return true; }
  finish(): void { if (this.isPlaying && !this.loop) { this.isPlaying = false; this.emit('complete'); } }
  destroy(): void { if (!this.pendingRemove) { this.stop(); this.pendingRemove = true; this.emit('destroy'); this.removeAllListeners(); } }
}

type Field = { value: string; fire: () => void };
const fields: Field[] = [];
const rigs: Rig[] = [];

class Rig {
  game!: FakeGame;
  readonly voices: Voice[] = [];
  readonly globalStops: string[] = [];
  readonly missing = new Set<string>();
  readonly clock: GameClock;
  readonly overrides = new Map<string, unknown>();
  sleeping = false;
  wake: (() => void) | undefined;
  setup: { readonly scene: CharacterSetupScene | GameSettingsScene; readonly nodes: readonly Shown[] } | undefined;
  audio!: GameAudio;
  constructor(readonly training: TrainingScene) {
    const clock = training.registry.get(GAME_CLOCK_KEY);
    assert(clock instanceof GameClock);
    this.clock = clock;
  }

  configure(): void {
    const scene = this.training;
    const get = scene.registry.get.bind(scene.registry);
    Object.assign(scene.registry, {
      get: (key: string) => this.overrides.has(key) ? this.overrides.get(key) : get(key),
      set: (key: string, value: unknown) => { this.overrides.set(key, value); },
    });
    const exists = scene.cache.audio.exists.bind(scene.cache.audio);
    scene.cache.audio.exists = (key: string) => !this.missing.has(key) && exists(key);
    const shared = scene.registry.get(GAME_AUDIO_KEY);
    assert(shared instanceof GameAudio);
    this.audio = shared;
    Object.assign(scene.sound, {
      add: (key: string, config?: { readonly loop?: boolean }) => {
        expect(scene.cache.audio.exists(key), 'a voice uses a decoded cached sound').toBe(true);
        const voice = new Voice(key, config?.loop === true);
        this.voices.push(voice);
        return voice;
      },
      remove: (voice: Voice) => { voice.destroy(); return true; },
      ...Object.fromEntries(['stopAll', 'removeAll', 'destroy'].map((method) => [method, () => {
        this.globalStops.push(method);
        for (const voice of this.voices) voice.destroy();
      }])),
    });
    const on = scene.events.on.bind(scene.events);
    scene.events.on = (event, callback, ...rest) => {
      if (event === 'wake') this.wake = () => { this.sleeping = false; callback(); };
      return on(event, callback, ...rest);
    };
    scene.scene.sleep = () => { this.sleeping = true; return scene.scene; };
    const launch = scene.scene.launch.bind(scene.scene);
    scene.scene.launch = (key: string, data?: object) => {
      if (key === CHARACTER_SETUP_SCENE_KEY || key === GAME_SETTINGS_SCENE_KEY) this.open(key, data);
      else launch(key, data);
      return scene.scene;
    };
  }

  open(key: string, data?: object): void {
    assert(this.game !== undefined);
    const scene = key === CHARACTER_SETUP_SCENE_KEY ? new CharacterSetupScene() : new GameSettingsScene();
    assert(key === CHARACTER_SETUP_SCENE_KEY || key === GAME_SETTINGS_SCENE_KEY);
    const before = new Set(this.game.shown());
    const events = new EventEmitter();
    const manager = {
      wake: () => { assert(this.wake !== undefined); this.wake(); return manager; },
      stop: (target?: string) => {
        if (target !== undefined) return manager;
        events.emit('shutdown');
        for (const node of this.setup?.nodes ?? []) { node.visible = false; node.interactive = false; }
        this.setup = undefined;
        return manager;
      },
      start: () => expect.fail('in-game settings must wake the retained club'),
    };
    Object.assign(scene, {
      add: this.training.add, registry: this.training.registry, scale: this.training.scale,
      events, scene: manager, input: this.training.input, tweens: this.training.tweens,
      cameras: { main: { setBackgroundColor: () => undefined } },
    });
    if (scene instanceof CharacterSetupScene) scene.create(data);
    else scene.create();
    this.setup = { scene, nodes: this.game.shown().filter((node) => !before.has(node)) };
  }

  run(ms: number): void {
    for (let elapsed = 0; elapsed < ms; elapsed += 20) { this.clock.run(20); this.game.run(20, 20); }
  }
  until(reached: () => boolean): void {
    for (let elapsed = 0; elapsed < 120_000 && !reached(); elapsed += 100) {
      for (const voice of this.voices.filter(({ key }) => key === TRAINER_HELLO.en.key || key === TRAINER_START.en.key)) voice.finish();
      this.run(100);
    }
    expect(reached(), `the complete requested lesson state must become observable: ${this.game.texts().join(' | ')}`).toBe(true);
  }
  fire(node: Shown, localX = 0): void {
    const listeners = node.listeners.filter(({ event }) => event === 'pointerdown');
    expect(listeners.length).toBeGreaterThan(0);
    for (const { handler, context } of listeners) handler.call(context, { id: 1, isDown: true }, localX, 0, { stopPropagation: () => undefined });
  }
  words(text: string): void {
    if (this.setup === undefined) {
      const label = this.game.shown().find((node) => node.kind === 'text' && node.text === text);
      assert(label !== undefined, `${text} is available`);
      this.game.tap({ x: label.x, y: label.y });
      return;
    }
    const nodes = this.setup.nodes;
    const label = nodes.find((node) => node.visible && node.kind === 'text' && node.text === text);
    assert(label !== undefined, `${text} is available in actual settings`);
    const target = nodes.find((node) => node.visible && node.kind === 'rectangle' && node.interactive
      && Math.abs(node.x - label.x) < 0.5 && Math.abs(node.y - label.y) < 0.5);
    assert(target !== undefined);
    this.fire(target);
  }
  ready(text: string): boolean {
    const label = this.game.shown().find((node) => node.kind === 'text' && node.text === text);
    return label !== undefined && this.game.shown().some((node) => {
      if (node.kind !== 'rectangle' || !node.interactive) return false;
      const box = boxOf(node);
      return label.x >= box.left && label.x <= box.left + box.width && label.y >= box.top && label.y <= box.top + box.height;
    });
  }
  settings(name: 'settings' | 'gameSettings'): void {
    const { width, height } = this.game.window;
    this.game.tap(buttonLayout(width, height)[name]);
    expect(this.sleeping, `${name} must sleep the retained room; actual lesson texts: ${this.game.texts().join(' | ')}`).toBe(true);
    assert(this.setup !== undefined);
    expect(this.setup.scene instanceof CharacterSetupScene).toBe(name === 'settings');
  }
  toggle(text: string): void {
    assert(this.setup !== undefined);
    const label = this.setup.nodes.find((node) => node.kind === 'text' && node.text === text);
    assert(label !== undefined);
    const target = this.setup.nodes.find((node) => node.kind === 'rectangle' && node.interactive && node.y === label.y && node.x > label.x);
    assert(target !== undefined);
    this.fire(target);
  }
  music(): Voice { const voice = this.voices.find(({ key, isPlaying }) => key === BACKGROUND_MUSIC.key && isPlaying); assert(voice !== undefined); return voice; }
  speech(): Voice { const voice = this.voices.filter(({ key }) => key === BJJ_SPEECH.en.watch.key).at(-1); assert(voice !== undefined); return voice; }
}

beforeEach(() => {
  rigs.length = 0; fields.length = 0; notices.length = 0;
  const storage = new Map([['gladius.character', JSON.stringify(PLAYER)], ['gladius.language', 'en']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
  vi.stubGlobal('document', { createElement: () => {
    let input = () => undefined;
    const field = { value: '', style: {}, blur: () => undefined, addEventListener: (event: string, handler: () => undefined) => { if (event === 'input') input = handler; }, fire: () => input() };
    fields.push(field);
    return field;
  } });
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const rig = rigs.find(({ training }) => training === this) ?? new Rig(this);
    if (!rigs.includes(rig)) rigs.push(rig);
    rig.configure();
    create.apply(this, args);
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function club(): Rig {
  const clock = clockAt('tuesday', 9);
  const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { size: DESKTOP, clock, player: PLAYER });
  const rig = rigs.at(-1);
  assert(rig !== undefined);
  rig.game = game;
  return rig;
}
function body(game: FakeGame): Shown {
  const found = game.shown().find(({ kind, key, depth }) => kind === 'image' && depth === 0 && /^room-(boy|girl)(-moving-(front|side))?$/.test(key));
  assert(found !== undefined);
  return found;
}
function distance(game: FakeGame): number {
  const player = body(game);
  const door = game.doorAt('right');
  return (door.left + door.width / 2 - player.x - player.displayWidth / 2) / Math.min(game.window.width / 800, game.window.height / 600);
}
function classmates(game: FakeGame): Shown[] {
  return game.shown().filter(({ kind, key, depth }) => kind === 'image' && depth !== 0 && /^room-(boy|girl)(-moving-(front|side))?$/.test(key));
}
function poses(game: FakeGame): object[] { return classmates(game).map(({ x, y, displayWidth, angle }) => ({ x, y, displayWidth, angle })); }

describe('shared audio and retained gym settings', () => {
  it('retains the canonical center and lesson time through both settings while cleanup owns only its speech', () => {
    const rig = club();
    rig.until(() => rig.game.texts().includes('Practice'));
    rig.game.holdButton('left', 600);
    rig.run(20);
    const centerDistance = distance(rig.game);
    const music = rig.music();
    rig.words('Practice');
    const first = rig.speech();
    rig.training.sound.add(BJJ_SPEECH.en.watch.key);
    const unrelated = rig.voices.at(-1);
    assert(unrelated !== undefined);
    unrelated.play();
    rig.words('Watch again');
    expect(first.pendingRemove).toBe(true);
    expect(unrelated.isPlaying).toBe(true);
    rig.run(1800);
    const voice = rig.speech();
    const time = rig.clock.totalMs();
    rig.settings('gameSettings');
    rig.game.resize(PHONE);
    rig.run(10_000);
    expect(rig.clock.totalMs()).toBe(time);
    expect(voice.isPaused).toBe(true);
    expect(music.isPlaying).toBe(true);
    expect(unrelated.isPlaying).toBe(true);
    rig.words('Back');
    rig.run(3500);
    expect(rig.game.texts()).not.toContain('Frame');
    rig.run(100);
    expect(rig.game.texts()).toContain('Frame');
    rig.words('Frame');
    rig.until(() => rig.game.texts().some((text) => text.includes('1 / 3')) && rig.ready('Hip escape'));
    rig.settings('settings');
    const answerTime = rig.clock.totalMs();
    const track = rig.setup?.nodes.find((node) => node.kind === 'rectangle' && node.listeners.some(({ event }) => event === 'pointermove'));
    assert(track !== undefined);
    rig.fire(track, 0);
    rig.run(10_000);
    expect(rig.clock.totalMs()).toBe(answerTime);
    rig.words('Done');
    expect(rig.training.registry.get(CHARACTER_REGISTRY_KEY)).toEqual(expect.objectContaining({ age: 3 }));
    expect(rig.game.texts().some((text) => text.includes('1 / 3'))).toBe(true);
    rig.words('Close');
    rig.run(20);
    expect(distance(rig.game), 'settings resize and body edits retain the same canonical center').toBeCloseTo(centerDistance, 5);
    expect(unrelated.isPlaying).toBe(true);
    expect(music.isPlaying).toBe(true);
    rig.game.resize(DESKTOP);
    rig.game.holdButton('right', 16_000);
    rig.game.tapHand('right');
    rig.until(() => rig.game.room === 'clubStreet');
    expect(unrelated.isPlaying).toBe(true);
    expect(music.isPlaying).toBe(true);
    expect(rig.globalStops).toEqual([]);
  });

  it('freezes gathering during invalid settings and resumes it without reviving muted or missing speech', () => {
    const rig = club();
    rig.until(() => rig.game.texts().includes("Let's start the training!"));
    const music = rig.music();
    const phrase = rig.voices.find(({ key, isPlaying }) => key === TRAINER_START.en.key && isPlaying);
    assert(phrase !== undefined);
    rig.settings('gameSettings');
    const frozen = poses(rig.game);
    expect(classmates(rig.game)).toHaveLength(4);
    rig.toggle('Sound effects');
    rig.run(5000);
    expect(poses(rig.game)).toEqual(frozen);
    expect(phrase.pendingRemove).toBe(true);
    expect(music.isPlaying).toBe(true);
    rig.words('Back');
    rig.run(120);
    const moved = poses(rig.game);
    expect(moved, 'return resumes actual classmate gathering, not an idle old formation').not.toEqual(frozen);
    rig.settings('settings');
    const paused = poses(rig.game);
    const name = fields.at(-2);
    assert(name !== undefined);
    name.value = ''; name.fire();
    rig.words('Done');
    expect(rig.sleeping).toBe(true);
    expect(notices).toContain('missingName');
    rig.run(5000);
    expect(poses(rig.game)).toEqual(paused);
    name.value = PLAYER.name; name.fire();
    rig.words('Done');
    rig.until(() => rig.game.texts().includes('Practice'));
    rig.settings('gameSettings');
    rig.toggle('Sound effects');
    for (const sound of Object.values(BJJ_SPEECH.en)) rig.missing.add(sound.key);
    rig.toggle('Music');
    expect(music.pendingRemove).toBe(true);
    rig.toggle('Music');
    expect(rig.music().isPlaying).toBe(true);
    rig.words('Back');
    rig.words('Practice');
    rig.run(5400);
    for (const [index, move] of ['Frame', 'Hip escape', 'Technical stand-up'].entries()) {
      rig.words(move);
      rig.until(() => rig.game.texts().some((text) => text.includes(`${index + 1} / 3`)) && rig.ready(index === 2 ? 'Practice' : 'Frame'));
    }
    expect(phrase.pendingRemove).toBe(true);
    expect(phrase.isPlaying).toBe(false);
    expect(rig.globalStops).toEqual([]);
  });
});
});

describe('keyboard-gym', () => {
const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
const WALK_MS = 12_000;
const FRAME_MS = 40;
const notices: (Notice | undefined)[] = [];
onNotice((notice) => { notices.push(notice); });

class Emitter {
  private readonly listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  on(event: string, callback: (...args: unknown[]) => void): this {
    const callbacks = this.listeners.get(event) ?? new Set();
    callbacks.add(callback);
    this.listeners.set(event, callbacks);
    return this;
  }
  off(event: string, callback: (...args: unknown[]) => void): this { this.listeners.get(event)?.delete(callback); return this; }
  emit(event: string, ...args: unknown[]): void { for (const callback of this.listeners.get(event) ?? []) callback(...args); }
}

class PeerMeeting implements Meeting {
  players: readonly OtherPlayer[] = [];
  readonly sent: SharedCharacter[] = [];
  readonly given: number[] = [];
  others = (): readonly OtherPlayer[] => this.players;
  here = (_place: string, character: SharedCharacter): void => { this.sent.push({ ...character }); };
  away = (): void => undefined;
  giveFive = (id: number): void => { this.given.push(id); };
  takeFives = (): readonly number[] => [];
}

type Runtime = {
  readonly scene: TrainingScene;
  readonly keyboard: Emitter;
  readonly events: Emitter;
  readonly meeting: PeerMeeting;
  paused: boolean;
  resume: (() => void) | undefined;
};
const runtimes: Runtime[] = [];

beforeEach(() => {
  notices.length = 0;
  runtimes.length = 0;
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const runtime: Runtime = { scene: this, keyboard: new Emitter(), events: new Emitter(), meeting: new PeerMeeting(), paused: false, resume: undefined };
    runtimes.push(runtime);
    const get = this.registry.get.bind(this.registry);
    this.registry.get = (key: string) => key === MEETING_KEY ? runtime.meeting : get(key);
    Object.assign(this, { input: { keyboard: runtime.keyboard }, game: { events: runtime.events }, textures: { exists: () => true } });
    const on = this.events.on.bind(this.events);
    this.events.on = (event, callback, ...rest) => {
      if (event === 'wake') runtime.resume = () => { runtime.paused = false; callback(); };
      return on(event, callback, ...rest);
    };
    this.scene.launch = vi.fn(() => this.scene);
    this.scene.sleep = () => { runtime.paused = true; return this.scene; };
    this.init(args[0]);
    create.apply(this, args);
  });
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function club(): { readonly game: FakeGame; readonly runtime: Runtime; readonly player: Shown } {
  const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, {
    size: DESKTOP, hasSounds: false, clock: clockAt('tuesday', 9), player: { age: 30 },
  });
  const runtime = runtimes.at(-1);
  assert(runtime !== undefined);
  const player = game.body();
  for (let elapsed = 0; elapsed < 120_000 && !game.texts().includes('Practice'); elapsed += 100) game.run(100);
  expect(game.texts()).toContain('Practice');
  return { game, runtime, player };
}

function key(runtime: Runtime, code: string, type = 'keydown'): void {
  if (runtime.paused) return;
  runtime.keyboard.emit(type, { type, code, key: code === 'Space' ? ' ' : code, repeat: false,
    altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault: () => undefined });
}

function hold(game: FakeGame, runtime: Runtime, code: string, ms: number): void {
  key(runtime, code);
  game.run(ms, FRAME_MS);
  key(runtime, code, 'keyup');
  game.run(FRAME_MS);
}

function distance(game: FakeGame, player: Shown): number {
  const door = game.doorAt('right');
  return (door.left + door.width / 2 - player.x - player.displayWidth / 2) / Math.min(game.window.width / 800, game.window.height / 600);
}

function tapCommand(game: FakeGame, text: string): void {
  const label = game.shown().find((shown) => shown.kind === 'text' && shown.text === text);
  assert(label !== undefined, `${text} must be available`);
  game.tap(label);
}

describe('desktop keys in the canonical gym', () => {
  it('matches pointer travel beyond one viewport and uses the projected exit with Space', () => {
    const keyboard = club();
    const pointer = club();
    hold(keyboard.game, keyboard.runtime, 'ArrowRight', WALK_MS);
    pointer.game.holdButton('right', WALK_MS, FRAME_MS);
    pointer.game.run(FRAME_MS);
    const right = distance(keyboard.game, keyboard.player);
    hold(keyboard.game, keyboard.runtime, 'ArrowLeft', WALK_MS);
    pointer.game.holdButton('left', WALK_MS, FRAME_MS);
    pointer.game.run(FRAME_MS);
    const left = distance(keyboard.game, keyboard.player);
    expect(left - right, 'held arrows traverse the full enlarged world').toBeGreaterThan(DESKTOP.width / 1.2);
    expect(left, 'keyboard and pointer use the same world bounds').toBeCloseTo(distance(pointer.game, pointer.player), 5);
    expect(keyboard.game.doorAt('right').left).toBeGreaterThan(DESKTOP.width);
    hold(keyboard.game, keyboard.runtime, 'ArrowRight', WALK_MS);
    expect(distance(keyboard.game, keyboard.player)).toBeCloseTo(right, 5);
    expect(keyboard.game.isHandShown('right')).toBe(true);
    key(keyboard.runtime, 'Space');
    key(keyboard.runtime, 'Space', 'keyup');
    for (let elapsed = 0; elapsed < 2000 && keyboard.game.room === 'club'; elapsed += FRAME_MS) keyboard.game.run(FRAME_MS);
    expect(keyboard.game.opened).toEqual(['clubStreet']);
  });

  it('uses the nearer peer rather than a competing projected club door', () => {
    const { game, runtime, player } = club();
    hold(game, runtime, 'ArrowRight', WALK_MS);
    const peer: OtherPlayer = { id: 7, gender: 'boy', age: 40, kimono: 'blue', pose: 'stand', x: 2212 / 2400 };
    runtime.meeting.players = [peer];
    const ready = (): boolean => {
      const body = game.shown().find((shown) => shown.kind === 'image' && shown.depth === -1.5);
      return body !== undefined && game.isHandShown('right') && game.shown().some((shown) => shown.kind === 'circle' && shown.interactive
        && Math.abs(shown.x - body.x - body.displayWidth / 2) < 0.5);
    };
    for (let elapsed = 0; elapsed < 1000 && !ready(); elapsed += FRAME_MS) game.run(FRAME_MS);
    expect(ready(), 'both competing hands and the remote body must be ready').toBe(true);
    key(runtime, 'Space');
    key(runtime, 'Space', 'keyup');
    game.run(FRAME_MS);
    expect(runtime.meeting.given, 'world-nearer peer wins over the competing door').toEqual([7]);
    expect(game.opened).toEqual([]);
    expect(distance(game, player)).toBeCloseTo(53, 5);
    hold(game, runtime, 'ArrowLeft', 1200);
    runtime.meeting.players = [{ ...peer, x: 0.99 }];
    game.run(200);
    key(runtime, 'Space');
    key(runtime, 'Space', 'keyup');
    expect(runtime.meeting.given, 'a distant peer cannot receive another high five').toEqual([7]);
  });

  it('keeps the offscreen exit unavailable and clears held keys through blur and lesson settings', () => {
    const { game, runtime, player } = club();
    hold(game, runtime, 'ArrowRight', WALK_MS);
    key(runtime, 'ArrowLeft');
    game.run(5000, FRAME_MS);
    runtime.events.emit('blur');
    game.run(FRAME_MS);
    const before = distance(game, player);
    expect(before, 'the exit is far across the canonical gym').toBeGreaterThan(1400);
    game.run(500);
    expect(distance(game, player), 'blur releases held movement').toBeCloseTo(before, 5);
    key(runtime, 'Space');
    key(runtime, 'Space', 'keyup');
    expect(game.opened).toEqual([]);
    game.resize(PHONE);
    game.run(FRAME_MS);
    expect(distance(game, player), 'rotation alone keeps world distance').toBeCloseTo(before, 5);
    game.resize(DESKTOP);
    hold(game, runtime, 'ArrowRight', WALK_MS);
    tapCommand(game, 'Practice');
    game.run(1000);
    key(runtime, 'Space');
    key(runtime, 'Space', 'keyup');
    expect(notices).toContain('closePractice');
    expect(game.opened).toEqual([]);
    key(runtime, 'ArrowUp');
    key(runtime, 'ArrowUp', 'keyup');
    key(runtime, 'ArrowLeft');
    game.tap(buttonLayout(DESKTOP.width, DESKTOP.height).settings);
    expect(runtime.paused).toBe(true);
    key(runtime, 'ArrowLeft', 'keyup');
    game.run(1000);
    assert(runtime.resume !== undefined);
    runtime.resume();
    tapCommand(game, 'Close');
    game.run(FRAME_MS);
    const returned = distance(game, player);
    game.run(500);
    expect(distance(game, player), 'settings release cannot queue ordinary movement').toBeCloseTo(returned, 5);
    hold(game, runtime, 'ArrowLeft', 200);
    expect(distance(game, player), 'a fresh key still works after Close').toBeGreaterThan(returned + 20);
  });
});
});

describe('scrolling-gym', () => {
const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
const WALK_MS = 20_000;
const FRAME_MS = 40;

afterEach(() => { vi.unstubAllGlobals(); });

describe('enlarged club world', () => {
  it('walks beyond one viewport and returns to the projected exit hand', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'en', setItem: () => undefined });
    const game = comeIn({ size: DESKTOP, hasSounds: false });
    const player = game.body();
    for (let elapsed = 0; elapsed < 120_000 && !game.texts().includes('Practice'); elapsed += 100) game.run(100);
    expect(game.texts()).toContain('Practice');
    const door = game.pictures(CLUB_DOOR)[0];
    assert(door !== undefined);
    const scale = Math.min(DESKTOP.width / 800, DESKTOP.height / 600);

    game.holdButton('right', WALK_MS, FRAME_MS);
    game.run(FRAME_MS);
    const atRight = (player.x + player.displayWidth / 2 - door.x - door.displayWidth / 2) / scale;
    game.holdButton('left', WALK_MS, FRAME_MS);
    game.run(FRAME_MS);
    const atLeft = (player.x + player.displayWidth / 2 - door.x - door.displayWidth / 2) / scale;

    expect(atRight - atLeft, 'world travel must exceed one original viewport').toBeGreaterThan(DESKTOP.width / scale);
    expect(door.x, 'the right-end door must pan out of view when walking left').toBeGreaterThan(DESKTOP.width);
    game.holdButton('left', WALK_MS, FRAME_MS);
    game.run(FRAME_MS);
    expect((player.x + player.displayWidth / 2 - door.x - door.displayWidth / 2) / scale).toBeCloseTo(atLeft, 5);
    game.holdButton('right', WALK_MS, FRAME_MS);
    game.run(FRAME_MS);
    expect((player.x + player.displayWidth / 2 - door.x - door.displayWidth / 2) / scale).toBeCloseTo(atRight, 5);

    const box = boxOf(door);
    const hand = game.shown().find((shown) => shown.kind === 'circle' && shown.interactive
      && shown.x > box.left && shown.x < box.left + box.width && shown.y > box.top && shown.y < box.top + box.height);
    assert(hand !== undefined, 'the exit hand must sit on the actual projected door');
    game.tap({ x: hand.x, y: hand.y });
    for (let elapsed = 0; elapsed < 2_000 && game.room === 'club'; elapsed += FRAME_MS) game.run(FRAME_MS);
    expect(game.room).toBe('clubStreet');
  });

  it('preserves the player-to-door world distance across unlike viewports and a zero-sized interruption', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'en', setItem: () => undefined });
    const game = comeIn({ size: DESKTOP, hasSounds: false });
    const player = game.body();
    for (let elapsed = 0; elapsed < 120_000 && !game.texts().includes('Practice'); elapsed += 100) game.run(100);
    expect(game.texts()).toContain('Practice');
    game.holdButton('left', WALK_MS, FRAME_MS);
    game.run(FRAME_MS);
    const door = game.pictures(CLUB_DOOR)[0];
    assert(door !== undefined);
    const distance = (person: Shown, landmark: Shown, scale: number): number =>
      (person.x + person.displayWidth / 2 - landmark.x - landmark.displayWidth / 2) / scale;
    const before = distance(player, door, Math.min(DESKTOP.width / 800, DESKTOP.height / 600));

    game.resize(PHONE);
    game.run(FRAME_MS);
    expect(distance(player, door, Math.min(PHONE.width / 800, PHONE.height / 600)), 'rotation changes projection, not world position').toBeCloseTo(before, 5);
    expect(before, 'the left wall remains separated from the far exit by the enlarged world').toBeLessThan(-1600);
    game.resize({ width: 0, height: 0 });
    game.run(500);
    game.resize(DESKTOP);
    game.run(FRAME_MS);
    expect(distance(player, door, Math.min(DESKTOP.width / 800, DESKTOP.height / 600))).toBeCloseTo(before, 5);
    game.holdButton('right', WALK_MS, FRAME_MS);
    game.run(FRAME_MS);
    expect(distance(player, door, Math.min(DESKTOP.width / 800, DESKTOP.height / 600))).toBeGreaterThan(-100);
  });
});
});

describe('shared-gym', () => {
const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
const PEER: OtherPlayer = { id: 7, x: 0.5, pose: 'stand', gender: 'boy', age: 30, kimono: 'blue' };

class RecordedMeeting implements Meeting {
  players: readonly OtherPlayer[] = [];
  readonly sent: SharedCharacter[] = [];
  readonly given: number[] = [];
  others = (): readonly OtherPlayer[] => this.players;
  here = (_place: string, character: SharedCharacter): void => { this.sent.push({ ...character }); };
  away = (): void => undefined;
  giveFive = (id: number): void => { this.given.push(id); };
  takeFives = (): readonly number[] => [];
}

class PeerStage implements OthersStage {
  place: Parameters<RoomPerson['show']>[0] | undefined;
  readonly hand = { x: 0, y: 0, visible: false, width: 0 };
  readonly stars: { x: number; y: number }[] = [];
  jumps = 0;
  tap: (() => void) | undefined;
  loadPerson = (): boolean => true;
  addPerson: OthersStage['addPerson'] = (look) => ({
    gait: personGait(look.gender, look.age),
    show: (place) => { this.place = place; },
    setDepth: () => undefined,
    destroy: () => undefined,
  });
  addHand = (): HandButton => {
    const circle = {
      setVisible: (visible: boolean) => { this.hand.visible = visible; return circle; },
      setPosition: (x: number, y: number) => { Object.assign(this.hand, { x, y }); return circle; },
      setDisplaySize: (width: number) => { this.hand.width = width; return circle; },
      on: (event: string, callback: () => void) => { if (event === 'pointerdown') this.tap = callback; return circle; },
    };
    const drawing = {
      setVisible: () => drawing,
      setPosition: () => drawing,
      setScale: () => drawing,
    };
    return { circle, drawing } as unknown as HandButton;
  };
  addStar = (): Phaser.GameObjects.Image => {
    const state = { x: 0, y: 0 };
    this.stars.push(state);
    const image = {
      setPosition: (x: number, y: number) => { Object.assign(state, { x, y }); return image; },
      setDisplaySize: () => image,
      setAlpha: () => image,
      destroy: () => undefined,
    };
    return image as unknown as Phaser.GameObjects.Image;
  };
  jump = (): boolean => { this.jumps += 1; return true; };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('shared gym world coordinates', () => {
  it('publishes canonical positions without changing them when the viewport rotates', () => {
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
    const meeting = new RecordedMeeting();
    const create = TrainingScene.prototype.create;
    vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
      const get = this.registry.get.bind(this.registry);
      this.registry.get = (key: string) => key === MEETING_KEY ? meeting : get(key);
      create.apply(this, args);
    });
    const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, {
      size: DESKTOP, hasSounds: false, clock: clockAt('tuesday', 9),
    });
    const player = game.body();
    for (let elapsed = 0; elapsed < 120_000 && !game.texts().includes('Practice'); elapsed += 100) game.run(100);
    expect(game.texts()).toContain('Practice');
    game.holdButton('left', 2500);
    game.run(40);
    const door = game.pictures(CLUB_DOOR)[0];
    assert(door !== undefined);
    const worldCenter = 2315 + (player.x + player.displayWidth / 2 - door.x - door.displayWidth / 2) / 1.2;
    const expected = Math.round(worldCenter / 2400 * 1000) / 1000;
    expect(meeting.sent.at(-1)?.x, 'the published center uses the full 2400-unit world').toBeCloseTo(expected, 5);
    for (const size of [PHONE, DESKTOP, PHONE]) {
      game.resize(size);
      game.run(40);
      expect(meeting.sent.at(-1)?.x, 'rotation alone must not publish a different position').toBeCloseTo(expected, 5);
    }
  });

  it('projects peers, reachable hands and celebration stars through each local camera', () => {
    for (const [size, viewOffset, projected] of [[DESKTOP, 900, 540], [PHONE, 450, 135]] as const) {
      const meeting = new RecordedMeeting();
      meeting.players = [PEER];
      const stage = new PeerStage();
      const others = addOthers(meeting, stage);
      const me = { ...size, heightShare: 1, offset: 1200, clubView: { viewOffset } };
      others.move(0, { me, isBusy: false, buttons: [] });
      assert(stage.place !== undefined);
      expect(stage.place.x + stage.place.size / 2, 'world midpoint aligns with the same landmark').toBeCloseTo(projected, 5);
      expect(walkedShare(me)).toBe(0.5);
      expect(stage.hand.visible).toBe(true);
      expect(stage.hand.x, 'the input target follows the peer, not viewport normalization').toBeCloseTo(projected, 5);
      assert(stage.tap !== undefined);
      stage.tap();
      others.move(0, { me, isBusy: false, buttons: [] });
      expect(meeting.given).toEqual([PEER.id]);
      expect(stage.jumps).toBe(1);
      expect(stage.stars).toHaveLength(3);
      expect(stage.stars[1]?.x).toBeCloseTo(projected, 5);
      const panned = { ...me, clubView: { viewOffset: viewOffset + 80 } };
      others.move(0, { me: panned, isBusy: false, buttons: [] });
      expect(stage.place.x + stage.place.size / 2).toBeCloseTo(projected - 80, 5);
      expect(stage.hand.x).toBeCloseTo(projected - 80, 5);
      expect(stage.stars[1]?.x).toBeCloseTo(projected - 80, 5);
      expect(walkedShare(panned), 'a pure pan changes only the view').toBe(0.5);
    }
  });

  it('refuses a far or offscreen peer after preserving age-independent world reach through resize', () => {
    const meeting = new RecordedMeeting();
    meeting.players = [{ ...PEER, x: 1250 / 2400, age: 3 }];
    const stage = new PeerStage();
    const others = addOthers(meeting, stage);
    const desktop = { ...DESKTOP, heightShare: 1, offset: 1200, clubView: { viewOffset: 900 } };
    others.move(0, { me: desktop, isBusy: false, buttons: [] });
    expect(stage.hand.visible, 'a peer 50 world units away is reachable').toBe(true);
    expect(stage.hand.x).toBeCloseTo(600, 5);
    const phone = { ...PHONE, heightShare: 0.6, offset: 1200, clubView: { viewOffset: 450 } };
    others.move(0, { me: phone, isBusy: false, buttons: [] });
    expect(stage.hand.visible).toBe(true);
    expect(stage.hand.x).toBeCloseTo(159.375, 5);
    meeting.players = [{ ...PEER, x: 1280 / 2400, age: 3 }];
    others.move(0, { me: phone, isBusy: false, buttons: [] });
    expect(stage.hand.visible, '80 world units exceeds the 75-unit reach').toBe(false);
    meeting.players = [{ ...PEER, x: 1250 / 2400, age: 3 }];
    others.move(0, { me: { ...phone, clubView: { viewOffset: 800 } }, isBusy: false, buttons: [] });
    expect(stage.hand.visible, 'an offscreen world-near peer must not offer a target').toBe(false);
    stage.tap?.();
    expect(meeting.given).toEqual([]);
  });
});
});

describe('scene', () => {
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 7 } as const;
const BAG: Inventory = { slots: [APPLE, undefined, BOTTLE, undefined], selected: 0 };
const FULL: Inventory = { slots: [APPLE, { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' }, { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' }, { item: 'soap', sourceId: 'toilet.washCabinet.soap' }], selected: 0 };
type Game = ReturnType<typeof startActualGame>;
const notices: string[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });
let network: ReturnType<typeof installActualSessions> | undefined;

beforeEach(() => { notices.length = 0; vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { network?.destroy(); network = undefined; vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function action(game: Game, label: string): void {
  const node = game.shown().find((node) => node.kind === 'text' && node.text === label);
  if (node !== undefined) game.tap(node);
}

function bottleHand(game: Game, use = true): void {
  const point = handPlace('waterBottle', game.window.width, game.window.height);
  for (let step = 0; step < 400; step += 1) {
    const actor = game.body();
    const center = actor.x + (0.5 - actor.originX) * actor.displayWidth;
    if (Math.abs(center - point.x) < 12) break;
    const direction = center < point.x ? 'right' : 'left';
    game.button(direction); game.run(20); game.button(direction, 'pointerup');
  }
  if (use) game.tap(point);
}

function practice(inventory: Inventory = BAG): Game {
  const game = startActualGame({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory });
  game.until(() => game.words().includes('Practice'));
  if (network === undefined) {
    game.text('Practice');
    game.until(() => game.words().includes('Frame') && game.words().includes('Hip escape'));
  }
  return game;
}

function connect(game: Game, before: number): BufferedSocket {
  const socket = socketForNewGame(before);
  sessionFrame(socket, 2100000);
  expect(game.clock().worldTime().mode).toBe('shared');
  game.text('Practice');
  game.until(() => game.words().includes('Frame') && game.words().includes('Hip escape'));
  return socket;
}

describe('hydration gameplay boundaries', () => {
  it('takes one full kitchen bottle into a free slot through its source action', () => {
    const game = startActualGame({ room: 'kitchen', inventory: { slots: [APPLE, undefined, undefined, undefined], selected: 0 } });
    game.use('fridge'); bottleHand(game);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, { ...BOTTLE, remainingSips: 12 }, null, null], selected: 1 });
    bottleHand(game); bottleHand(game);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, { ...BOTTLE, remainingSips: 12 }, null, null], selected: 1 });
  });

  it('refuses a full-bag bottle pickup without losing possessions or the source water', () => {
    const game = startActualGame({ room: 'kitchen', inventory: FULL });
    game.use('fridge'); bottleHand(game);
    expect(notices).toContain('inventoryFull');
    expect(game.checkpoint()).toEqual({ slots: FULL.slots, selected: 0 });
    game.use('apple'); bottleHand(game);
    expect(game.checkpoint()).toEqual({ slots: [{ ...BOTTLE, remainingSips: 12 }, ...FULL.slots.slice(1)], selected: 0 });
  });

  it('refuses bottle pickup during unfinished food use without changing either source', () => {
    const inventory: Inventory = { ...FULL, slots: [APPLE, undefined, undefined, undefined] };
    const game = startActualGame({ room: 'kitchen', inventory });
    game.use('fridge');
    bottleHand(game, false);
    action(game, 'Eat');
    const point = handPlace('waterBottle', game.window.width, game.window.height);
    game.tap(point);
    expect(notices).toContain('inventoryBusy');
    expect(game.checkpoint()).toMatchObject({ using: { slot: 0, elapsedMs: 0 } });
  });

  it('carries partial bottle contents and hydration progress across a real room transition', () => {
    const hydration = { phase: 'training', elapsedMs: 6000, sips: 2 } as const;
    const game = startActualGame({ room: 'kitchen', from: 'hall', inventory: BAG, hydration });
    game.use('leftDoor'); game.run(600);
    expect(game.transitions.at(-1)?.data).toMatchObject({ inventory: BAG, hydration });
  });

  it('keeps empty water and remaining recovery through both settings and refused saves', () => {
    const inventory: Inventory = { ...BAG, slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 0 }, undefined] };
    const hydration = { phase: 'recovering', remainingMs: 1700, sips: 1 } as const;
    const game = startActualGame({ room: 'kitchen', from: 'hall', inventory, hydration });
    game.refuseSaves(); game.button('settings'); game.run(9000); game.text('Done');
    game.button('gameSettings'); game.run(9000); game.text('Back');
    game.use('leftDoor'); game.run(600);
    expect(game.transitions.at(-1)?.data).toMatchObject({ inventory, hydration });
    expect(game.refusedWrites()).toBeGreaterThan(0);
  });

  it('drinks from an unselected bottle during practice without spending food or granting answers', () => {
    const game = practice();
    action(game, 'Drink');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, null, { ...BOTTLE, remainingSips: 6 }, null], selected: 0 });
    expect(game.words()).toContain(`${TEXTS.en.bjj.turn} 0 / 3`);
  });

  it('refuses an empty practice bottle with the water-empty notice instead of crediting a sip', () => {
    const game = practice({ ...BAG, slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 0 }, undefined] });
    action(game, 'Drink');
    expect(notices).toContain('waterEmpty');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, null, { item: 'waterBottle', sourceId: BOTTLE.sourceId }, null], selected: 0 });
    game.run(36000);
    expect(notices).toContain('dehydrated');
  });

  it('retains the interval across replay and Close and blocks answers during recovery', () => {
    const game = practice();
    action(game, 'Drink'); action(game, 'Drink');
    game.run(18000); game.text('Watch again'); game.text('Close'); game.text('Practice');
    game.run(18000);
    expect(notices).toContain('dehydrated');
    action(game, 'Frame'); game.run(1700);
    expect(game.words()).toContain(`${TEXTS.en.bjj.turn} 0 / 3`);
    game.run(7400); action(game, 'Frame'); game.run(1700);
    expect(game.words()).toContain(`${TEXTS.en.bjj.turn} 1 / 3`);
  });

  it('excludes both shared-time settings spans but retains the earlier eligible half interval', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const game = practice(); const socket = connect(game, 0);
    action(game, 'Drink'); action(game, 'Drink'); action(game, 'Drink');
    sessionFrame(socket, 2106000, 2); game.run(20);
    game.button('settings'); sessionFrame(socket, 2118000, 3); game.run(20); game.text('Done');
    game.button('gameSettings'); sessionFrame(socket, 2130000, 4); game.run(20); game.text('Back');
    sessionFrame(socket, 2135999, 5); game.run(20);
    expect(notices).not.toContain('dehydrated');
    sessionFrame(socket, 2136000, 6); game.run(20);
    expect(notices).not.toContain('dehydrated');
    sessionFrame(socket, 2147999, 7); game.run(20);
    expect(notices).not.toContain('dehydrated');
    sessionFrame(socket, 2148000, 8); game.run(20);
    expect(notices).toContain('dehydrated');
  });

  it('excludes zero-size shared duration and retains partial recovery on return', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const game = practice(); const socket = connect(game, 0);
    sessionFrame(socket, 2112000, 2); game.run(20);
    expect(notices).toContain('dehydrated');
    sessionFrame(socket, 2113000, 3); game.run(20);
    game.resize({ width: 0, height: 0 }); sessionFrame(socket, 2125000, 4); game.run(20);
    game.resize({ width: 1180, height: 820 });
    sessionFrame(socket, 2126999, 5); game.run(20); action(game, 'Frame'); game.run(1700);
    expect(game.words()).toContain(`${TEXTS.en.bjj.turn} 0 / 3`);
    sessionFrame(socket, 2127000, 6); game.run(20); action(game, 'Frame'); game.run(1700);
    expect(game.words()).toContain(`${TEXTS.en.bjj.turn} 1 / 3`);
  });

  it('ignores forward and backward calendar corrections but counts actual shared duration once', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const game = practice(); const socket = connect(game, 0);
    sessionFrame(socket, 2106000, 2); game.run(20);
    socket.close(); vi.advanceTimersByTime(1000); const next = socketForNewGame(1);
    sessionFrame(next, 9000000, 1, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'); game.run(20);
    next.close(); vi.advanceTimersByTime(1000); const back = socketForNewGame(2);
    sessionFrame(back, 480000, 1, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'); game.run(20);
    expect(notices).not.toContain('dehydrated');
    sessionFrame(back, 485999, 2, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'); game.run(20);
    expect(notices).not.toContain('dehydrated');
    sessionFrame(back, 486000, 3, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'); game.run(20);
    expect(notices).toContain('dehydrated');
  });

  it('does not count duplicate or stale shared snapshots as a second duration', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const game = practice(); const socket = connect(game, 0);
    sessionFrame(socket, 2106000, 2); game.run(20);
    sessionFrame(socket, 2106000, 2); game.run(20);
    sessionFrame(socket, 9999999, 1); game.run(20);
    expect(notices).not.toContain('dehydrated');
    sessionFrame(socket, 2112000, 3); game.run(20);
    expect(notices).toContain('dehydrated');
  });

  it('isolates two connected players drinking and settings while sending only allowed presence fields', async () => {
    vi.useFakeTimers(); network = installActualSessions({ managed: true });
    const a = startActualGame({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory: BAG });
    const socketA = socketForNewGame(0); sessionFrame(socketA, 2100000); a.run(20);
    const b = startActualGame({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory: BAG });
    const socketB = socketForNewGame(1); sessionFrame(socketB, 2100000); b.run(20);
    const sessionB = network.sessions.get(b.clock()); assert(sessionB !== undefined);
    action(a, 'Drink');
    expect(socketA.ackIntent({
      inventory: toWireInventory({ slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 6 }, undefined], selected: 0 }),
      domains: [{ value: { case: 'hydration', value: create(HydrationStateSchema, { phase: 1, elapsedGameMs: 0, sips: 1, viewSuspended: false, illnessSequence: 0n }) } }],
    }).body).toMatchObject({ case: 'hydrationDrink' });
    a.run(20);
    a.button('gameSettings');
    expect(socketA.ackIntent({ paused: true }).body).toMatchObject({ case: 'pause' });
    b.text('Watch again');
    expect(socketB.ackIntent().body).toMatchObject({ case: 'club', value: { action: 3 } });
    sessionFrame(socketA, 2106000, 2); sessionFrame(socketB, 2106000, 2); a.run(20); b.run(20);
    const secret = new TextEncoder().encode(`sourceId=${BOTTLE.sourceId};remainingSips=6`);
    socketB.receive({ payload: { case: 'players', value: { players: [{ id: 11n, character: { x: 0.5, pose: 1, gender: 1, age: 30, kimono: 'blue', belt: 2, busy: true } }] } } }, Uint8Array.from([0xa2, 0x06, secret.length, ...secret]));
    expect(a.clock().totalMs()).toBe(b.clock().totalMs());
    expect(a.checkpoint()).toEqual({ slots: [APPLE, null, { ...BOTTLE, remainingSips: 6 }, null], selected: 0 });
    expect(b.checkpoint()).toEqual({ slots: [APPLE, null, BOTTLE, null], selected: 0 });
    expect(sessionB.others()).toEqual([{ id: 11, x: 0.5, pose: 'stand', gender: 'girl', age: 30, kimono: 'blue', belt: 'white', busy: true }]);
    expect(socketA.intents().map((intent) => intent.body.case)).toEqual(['hydrationDrink', 'pause']);
    expect(socketB.intents().map((intent) => intent.body.case)).toEqual(['club']);
    for (const socket of [socketA, socketB]) {
      const frames = socket.frames();
      expect(frames[0]?.payload.case).toBe('openGame');
      assert(frames[0]?.payload.case === 'openGame' && frames[0].payload.value.request.case === 'create');
      expect(frames[0].payload.value.request.value.inventory?.slots).toMatchObject([
        { index: 0, item: 'apple', sourceId: APPLE.sourceId },
        { index: 2, item: 'waterBottle', sourceId: BOTTLE.sourceId, details: { case: 'waterBottle', value: { remainingSips: 7 } } },
      ]);
      expect(frames.some((frame) => frame.payload.case === 'here')).toBe(false);
      for (const bytes of socket.sent.slice(1)) {
        const text = new TextDecoder().decode(bytes);
        expect(text).not.toContain(BOTTLE.sourceId);
        expect(text).not.toContain('remainingSips');
      }
    }
  });

  it('keeps an empty player refusal and illness separate from a hydrated peer', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const a = practice({ ...BAG, slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 0 }, undefined] }); const socketA = connect(a, 0);
    const b = practice(); const socketB = connect(b, 1);
    action(a, 'Drink');
    expect(notices).toContain('waterEmpty');
    action(b, 'Drink'); action(b, 'Drink'); action(b, 'Drink');
    sessionFrame(socketA, 2112000, 2); a.run(20);
    expect(notices).toContain('dehydrated'); notices.length = 0;
    sessionFrame(socketB, 2112000, 2); b.run(20);
    expect(notices).not.toContain('dehydrated');
    expect(b.checkpoint()).toEqual({ slots: [APPLE, null, { ...BOTTLE, remainingSips: 4 }, null], selected: 0 });
    expect(a.clock().totalMs()).toBe(b.clock().totalMs());
  });
});
});

describe('closed-recovery-overshoot', () => {
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 7 } as const;
const notices: string[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });
let network: ReturnType<typeof installActualSessions> | undefined;

beforeEach(() => { notices.length = 0; vi.useFakeTimers(); network = installActualSessions(); });
afterEach(() => {
  network?.destroy(); network = undefined;
  vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

function recoveringPractice() {
  const game = startActualGame({ room: 'club', from: 'clubStreet', kimonoOn: true,
    inventory: { slots: [APPLE, undefined, BOTTLE, undefined], selected: 0 } });
  game.until(() => game.words().includes('Practice'));
  const socket = socketForNewGame(0);
  let worldMs = 2100000;
  let sequence = 1;
  sessionFrame(socket, worldMs, sequence);
  game.text('Practice');
  game.until(() => game.words().includes('Frame') && game.words().includes('Hip escape'));
  const advance = (elapsedGameMs: number): void => {
    worldMs += elapsedGameMs;
    sessionFrame(socket, worldMs, ++sequence);
    game.run(20);
  };
  advance(12000);
  expect(notices.filter((notice) => notice === 'dehydrated')).toHaveLength(1);
  game.text('Drink'); game.text('Drink');
  advance(2000);
  expect(game.checkpoint()).toEqual({ slots: [APPLE, null, { ...BOTTLE, remainingSips: 5 }, null], selected: 0 });
  return { game, advance };
}

describe('closed-practice recovery eligibility', () => {
  it.each([
    { label: 'small', elapsedGameMs: 1500 },
    { label: 'large', elapsedGameMs: 13000 },
  ])('excludes $label recovery overshoot and idle duration until explicit Practice', ({ elapsedGameMs }) => {
    const { game, advance } = recoveringPractice();
    game.text('Close');
    advance(elapsedGameMs);
    expect(notices.filter((notice) => notice === 'dehydrated')).toHaveLength(1);
    expect(game.words()).toContain('Practice');

    advance(17000);
    expect(notices.filter((notice) => notice === 'dehydrated')).toHaveLength(1);
    game.text('Practice');
    game.until(() => game.words().includes('Frame') && game.words().includes('Hip escape'));
    expect(game.words()).toContain('Water 2 / 3 · 12 min Sips left: 5');

    advance(11999);
    expect(notices.filter((notice) => notice === 'dehydrated')).toHaveLength(1);
    expect(game.words()).toContain('Drink three sips every twelve training minutes. Water 2 / 3 · 1 min · Sips left: 5');
    advance(1);
    expect(notices.filter((notice) => notice === 'dehydrated')).toHaveLength(2);
    expect(game.words()).toContain('You feel unwell. Rest · 3 min Sips left: 5');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, null, { ...BOTTLE, remainingSips: 5 }, null], selected: 0 });
  });

  it('keeps full recovery overshoot eligible when Practice remains active', () => {
    const { game, advance } = recoveringPractice();
    advance(13000);
    expect(notices.filter((notice) => notice === 'dehydrated')).toHaveLength(2);
    expect(game.words()).toContain('You feel unwell. Rest · 3 min Sips left: 5');
    expect(game.words()).toContain(`${TEXTS.en.bjj.turn} 0 / 3`);
    advance(3000);
    expect(game.words()).toContain('Water 0 / 3 · 12 min Sips left: 5');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, null, { ...BOTTLE, remainingSips: 5 }, null], selected: 0 });
  });
});
});

describe('resize-boundary', () => {
let network: ReturnType<typeof installActualSessions> | undefined;
afterEach(() => {
  network?.destroy(); network = undefined;
  vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe('hydration resize boundary regression', () => {
  it('settles visible world duration before excluding the zero-size span', () => {
    vi.useFakeTimers();
    const notices: string[] = [];
    onNotice((notice) => { if (notice !== undefined) notices.push(notice); });
    network = installActualSessions();
    const game = startActualGame({ room: 'club', from: 'clubStreet', kimonoOn: true });
    game.until(() => game.words().includes('Practice'));
    const socket = socketForNewGame(0);
    sessionFrame(socket, 2100000);
    game.text('Practice');
    game.until(() => game.words().includes('Frame') && game.words().includes('Hip escape'));

    sessionFrame(socket, 2111999, 2);
    game.resize({ width: 0, height: 0 });
    sessionFrame(socket, 2123999, 3);
    game.resize({ width: 1180, height: 820 });
    game.run(20);
    expect(notices).not.toContain('dehydrated');

    sessionFrame(socket, 2124000, 4);
    game.run(20);
    expect(notices).toContain('dehydrated');
  });
});
});

describe('short-landscape', () => {
const LANDSCAPE = { width: 480, height: 320 };
const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 1, kimono: 'white', pet: 'none', homeStop: 'varketili' };
const CHOICES = ['Frame', 'Hip escape', 'Technical stand-up', 'Bridge', 'Hip switch'] as const;

function target(game: SchoolGame, words: string): Shown {
  const label = game.shown().find((node) => node.kind === 'text' && node.text === words);
  assert(label !== undefined, `the lesson must display ${words}`);
  const hits = game.shown().filter((node) => node.kind === 'rectangle' && node.x === label.x
    && label.y >= node.y - node.originY * node.displayHeight
    && label.y <= node.y + (1 - node.originY) * node.displayHeight);
  expect(hits, `one target for ${words}`).toHaveLength(1);
  const hit = hits[0];
  assert(hit !== undefined);
  return hit;
}

beforeEach(englishDevice);
afterEach(() => vi.unstubAllGlobals());

describe('short-landscape lesson geometry (TECH-150 B2)', () => {
  it.each(['club', 'school'] as const)('keeps %s actors positive and command targets separate after answer-phase rotation', (place) => {
    const game = new SchoolGame({ room: 'bedroom', kimonoOn: true });
    const lesson = startBjjLesson(game.scene, {
      language: 'en', player: () => PLAYER, ready: () => true, onStart: () => undefined,
      lessonLabel: () => place === 'school' ? 'Lessons 0 / 5 · Lesson 1 / 5' : '',
    });
    lesson.begin();
    lesson.passTime(5_400);
    expect(lesson.state.phase).toBe('choosing');
    game.resize(LANDSCAPE);
    lesson.layOut();

    for (const phase of ['choosing', 'moving'] as const) {
      expect(lesson.state.phase).toBe(phase);
      const coach = game.shown().find((node) => node.kind === 'image' && node.key === BJJ_COACH.key);
      const player = lesson.playerPlace();
      assert(coach !== undefined);
      assert(player !== undefined);
      expect.soft(bjjStage(LANDSCAPE.width, LANDSCAPE.height, true).size, `${place}/${phase}: stage actor size`).toBeGreaterThan(0);
      expect.soft(coach.displayWidth, `${place}/${phase}: rendered coach size`).toBeGreaterThan(0);
      expect.soft(player.size, `${place}/${phase}: public player placement size`).toBeGreaterThan(0);
      expect(player.size / (0.85 * characterLook(PLAYER.gender, PLAYER).heightShare), `${place}/${phase}: player and coach use the same lesson scale`)
        .toBeCloseTo(coach.displayWidth, 6);

      const overlaps: string[] = [];
      for (const command of ['Watch again', 'Close']) {
        const button = target(game, command);
        expect(button.interactive, `${phase}: ${command} stays available`).toBe(true);
        for (const choice of CHOICES) {
          const card = target(game, choice);
          if (Math.abs(button.x - card.x) < (button.displayWidth + card.displayWidth) / 2
            && Math.abs(button.y - card.y) < (button.displayHeight + card.displayHeight) / 2) {
            overlaps.push(`${command}/${choice}`);
          }
        }
      }
      expect.soft(overlaps, `${place}/${phase}: command and card targets must not intersect`).toEqual([]);
      if (phase === 'choosing') game.tapPoint(target(game, 'Frame'));
    }
    lesson.destroy();
  });
});
});

describe('the trainer speech bubble at every reference window', () => {
  const WINDOWS = [[390, 844], [844, 390], [750, 331], [820, 1180], [1180, 820]] as const;

  // a text as Phaser measures it: each line 0.6 em per character, 1.2 em high
  function speechAt(width: number, height: number) {
    const words = { text: '', fontSize: 16 };
    const lines = (): string[] => words.text.split('\n');
    const text: object = new Proxy({}, {
      get: (_target, key) => {
        if (key === 'width') return Math.max(...lines().map((line) => line.length * 0.6 * words.fontSize));
        if (key === 'height') return lines().length * 1.2 * words.fontSize;
        if (key === 'setText') return (value: string) => { words.text = value; return text; };
        if (key === 'setFontSize') return (value: string | number) => { words.fontSize = Number.parseFloat(String(value)); return text; };
        return () => text;
      },
    });
    const bubbles: { x: number; y: number; width: number; height: number; border: number }[] = [];
    let border = 0;
    const graphics: object = new Proxy({}, {
      get: (_target, key) => {
        if (key === 'clear') return () => { bubbles.length = 0; return graphics; };
        if (key === 'lineStyle') return (lineWidth: number) => { border = lineWidth; return graphics; };
        if (key === 'fillRoundedRect') return (x: number, y: number, w: number, h: number) => { bubbles.push({ x, y, width: w, height: h, border }); return graphics; };
        return () => graphics;
      },
    });
    const scene = { add: { text: () => text, graphics: () => graphics } } as unknown as Phaser.Scene;
    const speech = addSpeech(scene, 1);
    return { speech, bubble: () => bubbles.at(-1) ?? expect.fail('no bubble drawn') };
  }

  it('keeps the whole bubble with its border below the clock strip for every trainer phrase in every language', () => {
    for (const [width, height] of WINDOWS) {
      for (const language of LANGUAGES) {
        const texts = TEXTS[language];
        for (const words of [texts.trainerHello, texts.trainerLate.girl, texts.trainerLate.boy, texts.trainerStart]) {
          const view = speechAt(width, height);
          view.speech.say(words);
          view.speech.layOut(width, height);
          const bubble = view.bubble();
          const where = `"${words}" in ${language} at ${width}x${height}`;
          expect(bubble.y - bubble.border / 2, `bubble border top below the clock strip: ${where}`).toBeGreaterThanOrEqual(clockStripHeight(width, height));
        }
      }
    }
  });
});
