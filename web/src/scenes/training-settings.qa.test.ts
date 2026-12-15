import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BED,
  BED_BOY,
  BED_GIRL,
  BEDSIDE_TABLE,
  BELT_GREY_WHITE,
  BELT_WHITE,
  BOY,
  BOY_GI,
  BOY_MOVING_FRONT,
  BOY_MOVING_SIDE,
  DOOR,
  EMBLEM,
  GIRL,
  GIRL_MOVING_FRONT,
  GIRL_MOVING_SIDE,
  KIMONO,
  KITCHEN_WALL_CABINET_OPEN,
  PET_CAT,
  PET_DOG,
  PET_DOG_SITTING,
  PLATE,
  ROOM_FLOOR,
  ROOM_WALLPAPER,
  ROOM_WALLPAPER_BLUE,
  TOILET_DOOR,
} from '../assets';
import { CHARACTER_REGISTRY_KEY, type CharacterDraft, KIMONO_COLORS, type KimonoColor } from '../character';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { nativeHud } from '../qa/school98/native-hud';
import { TEXTS } from '../texts';
import { CharacterSetupScene } from './character-setup';
import { ClockScene } from './clock';
import { GameSettingsScene } from './game-settings';
import { type ButtonName, buttonLayout, handPlace, type RoomName, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown', SLEEP: 'sleep', WAKE: 'wake' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class {},
}));

const STORAGE_KEY = 'gladius.character';
const SETUP = 'character-setup';
const TRAINING = 'training';
const WALLPAPER_INDEX = 0;
const BED_INDEX = 3;
const EMBLEM_INDEX = 4;
// in the 400x400 frame of a person the drawing is 240 wide
const DRAWN_WIDTH_SHARE = 240 / 400;
const TOLERANCE = 0.5;
const FRAME_MS = 16;
const SHORT_MS = 500;
const IN_AIR_MS = 160;
// longer than any jump
const JUMP_MS = 3_000;
const AGE_MIN = 3;
const AGE_MAX = 50;
const CHILD_AGE = 10;
const ADULT_AGE = 30;

const ROOM_KEYS: ReadonlySet<string> = new Set(
  [ROOM_WALLPAPER, ROOM_WALLPAPER_BLUE, ROOM_FLOOR, BEDSIDE_TABLE, BED, BED_BOY, BED_GIRL, EMBLEM, DOOR, TOILET_DOOR].map(({ key }) => key),
);

type WindowSize = { readonly width: number; readonly height: number };

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const LANDSCAPE_DESKTOP: WindowSize = { width: 1280, height: 720 };
const SMALL_PHONE: WindowSize = { width: 320, height: 480 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };
const VERY_TALL: WindowSize = { width: 320, height: 2160 };
// with free space on both sides of the person
const WIDE: WindowSize = { width: 2400, height: 800 };
const EVERY_WINDOW = [IPAD_LANDSCAPE, IPAD_PORTRAIT, LANDSCAPE_DESKTOP, SMALL_PHONE, VERY_WIDE, VERY_TALL, WIDE];

const BOY_ANSWERS: CharacterDraft = {
  gender: 'boy',
  name: 'Ника',
  age: CHILD_AGE,
  belt: 'grey-white',
  floor: 3,
  kimono: 'blue',
  pet: 'cat',
  petName: 'Мурка',
};

type Handler = (...args: unknown[]) => unknown;
type Finger = { readonly id: number; readonly isDown: boolean };
type Listener = { readonly event: string; readonly handler: Handler };
type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
type Person = { readonly left: number; readonly feet: number; readonly height: number };
type Field = { value: string; readonly fire: (event: string) => void };

type Shown = {
  readonly kind: 'image' | 'circle' | 'triangle' | 'rectangle' | 'graphics' | 'text';
  readonly texture: string;
  text: string;
  tint: number | undefined;
  x: number;
  y: number;
  originX: number;
  originY: number;
  displayWidth: number;
  displayHeight: number;
  visible: boolean;
  interactive: boolean;
  readonly listeners: Listener[];
};

type Game = {
  readonly clock: GameClock;
  readonly character: () => unknown;
  readonly lifecycle: string[];
  readonly room: () => RoomName;
  // back to front, only of the screen that is open now
  readonly shown: () => readonly Shown[];
  readonly fields: () => readonly Field[];
  // every screen of the game so far, the one that is open now at the end
  readonly opened: readonly string[];
  readonly window: () => WindowSize;
  readonly urlOf: (texture: string) => string | undefined;
  readonly fireAt: (event: string, x: number, y: number, finger?: Finger) => void;
  readonly run: (ms: number) => void;
  readonly resize: (size: WindowSize) => void;
};

const FIRST_FINGER: Finger = { id: 1, isDown: true };
const SECOND_FINGER: Finger = { id: 2, isDown: true };

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// a shape or a picture as in Phaser: its origin is the middle, and a scale multiplies its own size
function gameObject(shown: Shown, ownWidth: number, ownHeight: number): object {
  const self: object = withFallback(
    Object.assign(shown, {
      width: ownWidth,
      height: ownHeight,
      setOrigin: (originX = 0.5, originY = originX) => Object.assign(shown, { originX, originY }) && self,
      setPosition: (x = 0, y = x) => Object.assign(shown, { x, y }) && self,
      setX: (x: number) => Object.assign(shown, { x }) && self,
      setY: (y: number) => Object.assign(shown, { y }) && self,
      setDisplaySize: (displayWidth: number, displayHeight: number) => Object.assign(shown, { displayWidth, displayHeight }) && self,
      setScale: (x: number, y = x) => Object.assign(shown, { displayWidth: x * ownWidth, displayHeight: y * ownHeight }) && self,
      setRadius: (radius: number) => Object.assign(shown, { displayWidth: 2 * radius, displayHeight: 2 * radius }) && self,
      setVisible: (visible: boolean) => Object.assign(shown, { visible }) && self,
      setTint: (tint: number) => Object.assign(shown, { tint }) && self,
      setText: (text: string) => Object.assign(shown, { text }) && self,
      setTexture: (texture: string) => Object.assign(shown, { texture }) && self,
      destroy: () => Object.assign(shown, { visible: false, interactive: false }) && self,
      setInteractive: () => Object.assign(shown, { interactive: true }) && self,
      on: (event: string, handler: Handler, context?: unknown) =>
        shown.listeners.push({ event, handler: handler.bind(context) }) && self,
    }),
  );
  return self;
}

function inputElement(): Field & Record<string, unknown> {
  const listeners: Listener[] = [];
  return {
    value: '',
    style: { cssText: '' },
    blur: () => undefined,
    addEventListener: (event: string, handler: Handler) => listeners.push({ event, handler }),
    fire: (event: string) => {
      for (const { handler } of listeners.filter((listener) => listener.event === event)) {
        handler();
      }
    },
  };
}

function drawnBox(item: Shown): Box {
  return {
    left: item.x - item.originX * item.displayWidth,
    top: item.y - item.originY * item.displayHeight,
    width: item.displayWidth,
    height: item.displayHeight,
  };
}

function covers(item: Shown, x: number, y: number): boolean {
  const { left, top, width, height } = drawnBox(item);
  return item.kind === 'circle'
    ? Math.hypot(x - item.x, y - item.y) <= width / 2
    : x >= left && x <= left + width && y >= top && y <= top + height;
}

// the two screens as Phaser runs them: one object of each for the whole game, one shared registry, one screen open at a time
function gameAt(firstScreen: string, size: WindowSize, firstRoom: Parameters<TrainingScene['create']>[0] = {}): Game {
  const scenes: Record<string, CharacterSetupScene | TrainingScene | GameSettingsScene> = {
    [SETUP]: new CharacterSetupScene(), [TRAINING]: new TrainingScene(), 'game-settings': new GameSettingsScene(),
  };
  const registry = new Map<string, unknown>();
  const urls = new Map<string, string>();
  const opened: string[] = [];
  const resizeHandlers: Handler[] = [];
  let shown: Shown[] = [];
  let fields: Field[] = [];
  const lifecycle: string[] = [];
  const state = new Map<string, { shown: Shown[]; fields: Field[]; handlers: { event: string; handler: Handler; once: boolean }[]; active: boolean }>();
  let room: RoomName = firstRoom?.room ?? 'bedroom';
  let next: (() => void) | undefined;
  let now = 1_000;
  let updateHud = (): void => undefined;

  const scale = withFallback({
    width: size.width,
    height: size.height,
    on: (event: string, handler: Handler) => event === 'resize' && resizeHandlers.push(handler),
    off: (_event: string, handler: Handler) => resizeHandlers.splice(0, resizeHandlers.length, ...resizeHandlers.filter((own) => own !== handler)),
  });
  const draw = (kind: Shown['kind'], x: number, y: number, width: number, height: number, texture = '', text = ''): object => {
    const item: Shown = {
      kind,
      texture,
      text,
      tint: undefined,
      x,
      y,
      originX: 0.5,
      originY: 0.5,
      displayWidth: width,
      displayHeight: height,
      visible: true,
      interactive: false,
      listeners: [],
    };
    shown.push(item);
    return gameObject(item, width, height);
  };
  const add = {
    container: () => withFallback({}),
    rectangle: (x = 0, y = 0, width = 0, height = 0) => draw('rectangle', x, y, width, height),
    circle: (x = 0, y = 0, radius = 128) => draw('circle', x, y, 2 * radius, 2 * radius),
    triangle: (x = 0, y = 0) => draw('triangle', x, y, 1, 1),
    graphics: () => draw('graphics', 0, 0, 1, 1),
    image: (x: number, y: number, texture: string) => draw('image', x, y, 0, 0, texture),
    text: (x: number, y: number, text: string) => draw('text', x, y, 0, 0, '', text),
    dom: (_x: number, _y: number, field: Field) => {
      fields.push(field);
      return withFallback({});
    },
  };
  const emit = (key: string, event: string): void => {
    const own = state.get(key);
    for (const listener of [...(own?.handlers ?? [])].filter((listener) => listener.event === event)) {
      if (listener.once && own !== undefined) own.handlers = own.handlers.filter((other) => other !== listener);
      listener.handler();
    }
  };
  const stop = (key: string): void => {
    emit(key, 'shutdown');
    state.delete(key);
  };
  const open = (key: string, data?: Parameters<TrainingScene['create']>[0] & { resumeTraining?: boolean }): void => {
    const scene = Object.entries(scenes).find(([own]) => own === key)?.[1];
    expect(scene, `the screen "${key}"`).toBeDefined();
    shown = [];
    fields = [];
    const own = { shown, fields, handlers: [] as { event: string; handler: Handler; once: boolean }[], active: true };
    state.set(key, own);
    if (key === TRAINING) room = data?.room ?? 'bedroom';
    opened.push(key);
    if (scene === undefined) {
      return;
    }
    Object.assign(scene, {
      add,
      scale,
      events: withFallback({
        on: (event: string, handler: Handler) => own.handlers.push({ event, handler, once: false }),
        once: (event: string, handler: Handler) => own.handlers.push({ event, handler, once: true }),
        off: (event: string, handler: Handler) => { own.handlers = own.handlers.filter((other) => other.event !== event || other.handler !== handler); },
      }),
      load: withFallback({ svg: (texture: string, url: string) => urls.set(texture, urls.get(texture) ?? url) }),
      input: withFallback({}),
      tweens: withFallback({}),
      cameras: { main: { setBackgroundColor: vi.fn().mockReturnThis() } },
      sound: withFallback({}),
      cache: { audio: { exists: () => false } },
      registry: {
        get: (name: string) => registry.get(name),
        set: (name: string, value: unknown) => registry.set(name, value),
        has: (name: string) => registry.has(name),
      },
      scene: {
        start: (other: string, data?: Parameters<TrainingScene['create']>[0]) => {
          lifecycle.push(`start:${other}`);
          next = () => { stop(key); open(other, data); };
        },
        restart: (data?: Parameters<TrainingScene['create']>[0]) => {
          lifecycle.push(`restart:${key}`);
          next = () => { stop(key); open(key, data); };
        },
        sleep: (other = key) => {
          lifecycle.push(`sleep:${other}`);
          const sleeping = state.get(other);
          if (sleeping !== undefined) sleeping.active = false;
          emit(other, 'sleep');
        },
        launch: (other: string, data?: { resumeTraining?: boolean }) => {
          lifecycle.push(`launch:${other}`);
          next = () => open(other, data);
        },
        wake: (other: string) => {
          lifecycle.push(`wake:${other}`);
          next = () => {
            const waking = state.get(other);
            expect(waking, 'wake keeps the original scene').toBeDefined();
            if (waking === undefined) return;
            shown = waking.shown;
            fields = waking.fields;
            waking.active = true;
            opened.push(other);
            emit(other, 'wake');
          };
        },
        stop: (other = key) => stop(other),
        isActive: (other = key) => state.get(other)?.active === true,
        isSleeping: (other = key) => state.get(other)?.active === false,
      },
    });
    if (scene === scenes[TRAINING]) {
      const hud = nativeHud(scene);
      Object.assign(scene, { scene: hud.plugin });
      updateHud = hud.update;
    }
    if ('preload' in scene) scene.preload();
    if (scene instanceof TrainingScene) scene.create(data);
    else if (scene instanceof CharacterSetupScene) scene.create(data);
    else scene.create();
  };
  const clockScene = new ClockScene();
  Object.assign(clockScene, {
    add, scale,
    registry: { get: (key: string) => registry.get(key), set: (key: string, value: unknown) => registry.set(key, value) },
    scene: { isActive: (key: string) => state.get(key)?.active === true },
  });
  clockScene.create();
  if (firstScreen === TRAINING) registry.set(CHARACTER_REGISTRY_KEY, BOY_ANSWERS);
  open(firstScreen, firstRoom);

  return {
    clock: registry.get(GAME_CLOCK_KEY) as GameClock,
    character: () => registry.get(CHARACTER_REGISTRY_KEY),
    lifecycle,
    room: () => room,
    shown: () => shown.filter((item) => item.visible),
    fields: () => fields,
    opened,
    window: () => ({ width: scale.width, height: scale.height }),
    urlOf: (texture) => urls.get(texture),
    fireAt: (event, x, y, finger = FIRST_FINGER) => {
      const target = shown.filter((item) => item.interactive && item.visible && covers(item, x, y)).at(-1);
      expect(target, `something answers a tap at (${x}, ${y})`).toBeDefined();
      if (target === undefined) {
        return;
      }
      const { left, top } = drawnBox(target);
      for (const { handler } of target.listeners.filter((listener) => listener.event === event)) {
        handler(finger, x - left, y - top, { stopPropagation: () => undefined });
      }
      if (next !== undefined) {
        const action = next;
        next = undefined;
        action();
      }
    },
    run: (ms) => {
      for (let passed = 0; passed < ms; passed += FRAME_MS) {
        now += FRAME_MS;
        clockScene.update(now, FRAME_MS);
        const training = scenes[TRAINING];
        if (state.get(TRAINING)?.active === true && training instanceof TrainingScene) training.update(now, FRAME_MS);
        if (next !== undefined) {
          const action = next;
          next = undefined;
          action();
        }
        updateHud();
      }
    },
    resize: ({ width, height }) => {
      Object.assign(scale, { width, height });
      for (const handler of [...resizeHandlers]) {
        handler({ width, height });
      }
    },
  };
}

function one(items: readonly Shown[], what: string): Shown {
  const [item] = items;
  expect(item, what).toBeDefined();
  if (item === undefined) {
    throw new Error(`the screen does not show ${what}`);
  }
  return item;
}

// the player has made the character on the setup screen and has come to the room
function playInRoom(answers: CharacterDraft, size: WindowSize = WIDE): Game {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(answers));
  const game = gameAt(SETUP, size);
  tapReady(game);
  expect(game.opened, 'the player is in the room').toEqual([SETUP, TRAINING]);
  return game;
}

function settingsButton(game: Game): Shown {
  const { width, height } = game.window();
  const { x, y, radius } = buttonLayout(width, height).settings;
  return one(
    game
      .shown()
      .filter(
        (item) =>
          item.kind === 'circle' &&
          item.interactive &&
          Math.abs(item.x - x) <= TOLERANCE &&
          Math.abs(item.y - y) <= TOLERANCE &&
          Math.abs(item.displayWidth - 2 * radius) <= TOLERANCE &&
          Math.abs(item.displayHeight - 2 * radius) <= TOLERANCE,
      ),
    `the round settings button in ${width}x${height}`,
  );
}

function tapSettings(game: Game, finger?: Finger): void {
  const { x, y } = settingsButton(game);
  game.fireAt('pointerdown', x, y, finger);
}

function fireArrow(game: Game, event: string, name: ButtonName, finger?: Finger): void {
  const { width, height } = game.window();
  const { x, y } = buttonLayout(width, height)[name];
  game.fireAt(event, x, y, finger);
}

function tapReady(game: Game): void {
  const { x, y } = one(
    game.shown().filter(({ text }) => text === TEXTS.ka.ready),
    'the button "Готово"',
  );
  game.fireAt('pointerdown', x, y);
}

function tapPicture(game: Game, texture: string, color?: KimonoColor): void {
  const { x, y } = one(
    game.shown().filter((item) => item.texture === texture && (color === undefined || item.tint === colorHex(color))),
    `the picture ${texture}`,
  );
  game.fireAt('pointerdown', x, y);
}

function tapAge(game: Game, age: number): void {
  const knob = one(
    game.shown().filter(({ kind }) => kind === 'circle'),
    'the knob of the age',
  );
  const track = one(
    game.shown().filter(({ interactive, y }) => interactive && y === knob.y),
    'the age picker',
  );
  const { left, width } = drawnBox(track);
  game.fireAt('pointerdown', left + (width * (age - AGE_MIN)) / (AGE_MAX - AGE_MIN), track.y);
}

function type(game: Game, index: 0 | 1, value: string): void {
  const field = game.fields()[index];
  expect(field, `text field ${index}`).toBeDefined();
  if (field !== undefined) {
    field.value = value;
    field.fire('input');
  }
}

function colorHex(color: KimonoColor): number | undefined {
  return KIMONO_COLORS.find(({ key }) => key === color)?.hex;
}

// what stands in every marked choice, in the order of the screen: a bigger shown frame around a tappable box marks a choice
function chosen(game: Game): readonly string[] {
  const shown = game.shown();
  const boxes = shown.filter(({ kind, interactive }) => kind === 'rectangle' && interactive);
  return boxes
    .filter((box) =>
      shown.some(
        (item) =>
          item.kind === 'rectangle' &&
          !item.interactive &&
          item.visible &&
          item.x === box.x &&
          item.y === box.y &&
          item.displayWidth > box.displayWidth &&
          item.displayHeight > box.displayHeight,
      ),
    )
    .map((box) => {
      const content = shown.find((item) => (item.kind === 'image' || item.kind === 'text') && item.x === box.x && item.y === box.y);
      return content?.texture === KIMONO.key ? `${KIMONO.key} ${content.tint}` : content?.texture || content?.text || '';
    });
}

function shownAge(game: Game): string {
  const question = one(
    game.shown().filter(({ text }) => text === TEXTS.ka.ageQuestion),
    'the question about the age',
  );
  return one(
    game.shown().filter(({ kind, x, y }) => kind === 'text' && y === question.y && x > question.x),
    'the age',
  ).text;
}

function expectBoyAnswers(game: Game): void {
  expect(chosen(game), 'gender, belt, floor, pet and kimono').toEqual([
    BOY.key,
    BELT_GREY_WHITE.key,
    '3',
    PET_CAT.key,
    `${KIMONO.key} ${colorHex('blue')}`,
  ]);
  expect(shownAge(game), 'age').toBe(String(CHILD_AGE));
  expect(
    game.fields().map(({ value }) => value),
    'name and pet name',
  ).toEqual(['Ника', 'Мурка']);
}

function roomImage(game: Game, index: number): Shown {
  return one(game.shown().filter(({ kind }) => kind === 'image').slice(index), `picture ${index} of the room`);
}

function pictureUrl(game: Game, index: number): string | undefined {
  return game.urlOf(roomImage(game, index).texture);
}

function bodyImage(game: Game): Shown {
  return one(game.shown().filter(({ kind, texture }) => kind === 'image' && [BOY, GIRL, BOY_MOVING_FRONT, BOY_MOVING_SIDE, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE].some(({ key }) => texture === key || texture === `room-${key}`)), 'the body of the person');
}

function person(game: Game): Person {
  const { left, top, width, height } = drawnBox(bodyImage(game));
  return { left: left + (width * (1 - DRAWN_WIDTH_SHARE)) / 2, feet: top + height, height };
}

function expectSettingsButton(game: Game): void {
  const { width, height } = game.window();
  const label = `${width}x${height}`;
  const { settings, left } = buttonLayout(width, height);

  expect(settings.radius, `${label}: size of the other buttons`).toBeCloseTo(left.radius, 6);
  expect(settings.x, `${label}: distance to the left edge`).toBeCloseTo(left.x, 6);
  expect(settings.y, `${label}: distance to the top edge`).toBeCloseTo(height - left.y, 6);
  expect(Math.min(settings.x, settings.y) - settings.radius, `${label}: whole in the window`).toBeGreaterThanOrEqual(0);
  expect(settings.x + settings.radius, `${label}: left of the emblem`).toBeLessThan(drawnBox(roomImage(game, EMBLEM_INDEX)).left);
  expect(settings.y + settings.radius, `${label}: above the other buttons`).toBeLessThan(left.y - left.radius);

  const shown = game.shown();
  expect(shown.indexOf(settingsButton(game)), `${label}: in front of the room and the person`).toBeGreaterThan(
    shown.map(({ kind }) => kind).lastIndexOf('image'),
  );
  expect(
    shown
      .filter(({ kind, interactive }) => interactive && kind === 'image')
      .map(({ texture }) => texture)
      .sort(),
    `${label}: only the doors take taps beside the round buttons`,
  ).toEqual([DOOR.key, TOILET_DOOR.key]);
  expect(shown.filter(({ kind, interactive }) => interactive && kind !== 'circle' && kind !== 'image').map(({ kind }) => kind), `${label}: four inventory slot targets`).toEqual(['rectangle', 'rectangle', 'rectangle', 'rectangle']);
}

function expectArrowsWork(game: Game, label: string): void {
  const openedBefore = [...game.opened];
  const start = person(game);

  fireArrow(game, 'pointerdown', 'left');
  game.run(SHORT_MS);
  fireArrow(game, 'pointerup', 'left');
  const afterLeft = person(game);
  expect(afterLeft.left, `${label}: a walk to the left`).toBeLessThan(start.left - 1);

  fireArrow(game, 'pointerdown', 'right');
  game.run(SHORT_MS);
  fireArrow(game, 'pointerup', 'right');
  const afterRight = person(game);
  expect(afterRight.left, `${label}: a walk to the right`).toBeGreaterThan(afterLeft.left + 1);

  fireArrow(game, 'pointerdown', 'up');
  game.run(IN_AIR_MS);
  expect(person(game).feet, `${label}: a jump`).toBeLessThan(start.feet - 1);
  game.run(JUMP_MS);
  expect(person(game).feet, `${label}: back on the floor`).toBeCloseTo(start.feet, 3);
  expect(game.opened, `${label}: no arrow opens a screen`).toEqual(openedBefore);
}

describe('the settings button of the training room', () => {
  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, String(value)),
    });
    vi.stubGlobal('document', { createElement: () => inputElement() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is a whole round button in the top-left corner, in front of the room (AC1)', () => {
    expectSettingsButton(playInRoom(BOY_ANSWERS, IPAD_LANDSCAPE));
  });

  it('is whole in the top-left corner in every window shape (AC1)', () => {
    for (const size of EVERY_WINDOW) {
      expectSettingsButton(playInRoom(BOY_ANSWERS, size));
    }
  });

  it('goes to the top-left corner after each of several resizes (AC1)', () => {
    const game = playInRoom(BOY_ANSWERS, IPAD_LANDSCAPE);

    for (const size of [IPAD_PORTRAIT, VERY_WIDE, VERY_TALL, IPAD_LANDSCAPE]) {
      game.resize(size);

      expectSettingsButton(game);
    }
  });

  it('opens the character setup screen at once on a tap (AC3)', () => {
    const game = playInRoom(BOY_ANSWERS);

    tapSettings(game);

    expect(game.opened, 'screens').toEqual([SETUP, TRAINING, SETUP]);
  });

  it('opens the character setup screen also while the character walks and jumps under other fingers (AC3)', () => {
    const game = playInRoom(BOY_ANSWERS);
    const start = person(game);
    fireArrow(game, 'pointerdown', 'left', FIRST_FINGER);
    fireArrow(game, 'pointerdown', 'up', SECOND_FINGER);
    game.run(IN_AIR_MS);
    expect(person(game).left, 'it walks').toBeLessThan(start.left - 1);
    expect(person(game).feet, 'it jumps').toBeLessThan(start.feet - 1);

    tapSettings(game, { id: 3, isDown: true });

    expect(game.opened, 'screens').toEqual([SETUP, TRAINING, SETUP]);
  });

  it('opens the setup screen with every answer of the player filled in (AC4)', () => {
    const game = playInRoom(BOY_ANSWERS);

    tapSettings(game);

    expectBoyAnswers(game);
  });

  it('opens the setup screen with the answers that the player changed on the visit before (AC4)', () => {
    const game = playInRoom(BOY_ANSWERS);
    tapSettings(game);
    tapPicture(game, GIRL.key);
    type(game, 0, 'Ася');
    tapAge(game, ADULT_AGE);
    tapPicture(game, BELT_WHITE.key);
    tapPicture(game, PET_DOG.key);
    type(game, 1, 'Рекс');
    tapPicture(game, KIMONO.key, 'red');
    tapReady(game);

    tapSettings(game);

    expect(chosen(game), 'gender, belt, floor, pet and kimono').toEqual([
      GIRL.key,
      BELT_WHITE.key,
      '3',
      PET_DOG.key,
      `${KIMONO.key} ${colorHex('red')}`,
    ]);
    expect(shownAge(game), 'age').toBe(String(ADULT_AGE));
    expect(
      game.fields().map(({ value }) => value),
      'name and pet name',
    ).toEqual(['Ася', 'Рекс']);
  });

  it('leads through "Готово" back to a room with the changed character, walls and bed (AC5)', () => {
    const game = playInRoom(BOY_ANSWERS);
    expect(pictureUrl(game, WALLPAPER_INDEX), 'walls of a boy').toBe(ROOM_WALLPAPER_BLUE.url);
    expect(pictureUrl(game, BED_INDEX), 'bed of a boy').toBe(BED_BOY.url);
    expect(game.urlOf(bodyImage(game).texture), 'a boy in the room').toBe(BOY.url);

    tapSettings(game);
    tapPicture(game, GIRL.key);
    tapReady(game);

    expect(game.opened, 'screens').toEqual([SETUP, TRAINING, SETUP, TRAINING]);
    expect(pictureUrl(game, WALLPAPER_INDEX), 'walls of a girl').toBe(ROOM_WALLPAPER.url);
    expect(pictureUrl(game, BED_INDEX), 'bed of a girl').toBe(BED_GIRL.url);
    expect(game.urlOf(bodyImage(game).texture), 'a girl in the room').toBe(GIRL.url);
  });

  it('leads back to a room with a grown-up and an adult bed when the player picks an adult age (AC5)', () => {
    const game = playInRoom(BOY_ANSWERS);
    const child = person(game);

    tapSettings(game);
    tapAge(game, ADULT_AGE);
    tapReady(game);

    expect(pictureUrl(game, BED_INDEX), 'bed of an adult').toBe(BED.url);
    expect(person(game).height, 'a taller person').toBeGreaterThan(child.height + 1);
  });

  it.each([
    'leads back to the same character at its current place when the player changes nothing (AC5)',
    'leads back to the same character at its first place when the player changes nothing (AC5)',
  ])('%s', () => {
    const game = playInRoom(BOY_ANSWERS);
    const start = person(game);
    fireArrow(game, 'pointerdown', 'left');
    game.run(SHORT_MS);
    expect(person(game).left, 'it walked away').toBeLessThan(start.left - 1);
    const walked = person(game);
    const reached = person(game);

    tapSettings(game);
    tapReady(game);

    expect(game.opened, 'screens').toEqual([SETUP, TRAINING, SETUP, TRAINING]);
    expect(pictureUrl(game, WALLPAPER_INDEX), 'walls of a boy').toBe(ROOM_WALLPAPER_BLUE.url);
    expect([BOY.url, BOY_MOVING_FRONT.url, BOY_MOVING_SIDE.url], 'the same boy, including his retained walking pose').toContain(game.urlOf(bodyImage(game).texture));
    expect(person(game).left, 'current horizontal place of the person').toEqual(walked.left);
    expect(person(game).height, 'unchanged character size').toEqual(start.height);
    expect(person(game).left, 'current horizontal position').toBeCloseTo(reached.left, 6);
    expect(person(game).height, 'unchanged body size').toBeCloseTo(reached.height, 6);
  });

  it('leaves the three arrow buttons working and opening no screen, also after a return to the room (AC6)', () => {
    const game = playInRoom(BOY_ANSWERS);
    expectArrowsWork(game, 'first visit');

    tapSettings(game);
    tapReady(game);

    expect(game.opened, 'screens').toEqual([SETUP, TRAINING, SETUP, TRAINING]);
    expectArrowsWork(game, 'after the return');
  });

  it('lets the character rest after a return when an arrow was held during the tap on the settings (AC6)', () => {
    const game = playInRoom(BOY_ANSWERS);
    fireArrow(game, 'pointerdown', 'left', FIRST_FINGER);
    game.run(SHORT_MS);

    tapSettings(game, SECOND_FINGER);
    tapReady(game);
    const back = person(game);
    game.run(SHORT_MS);

    expect(person(game), 'it stands still').toEqual(back);
    expectArrowsWork(game, 'after the return');
  });

  it('TECH-138 opens a separate game settings scene while retaining the character shortcut', () => {
    const game = playInRoom(BOY_ANSWERS);
    tapSettings(game);
    expect(game.lifecycle.slice(-2), 'character entry pauses instead of destroying gameplay').toEqual(['sleep:training', 'launch:character-setup']);
    tapReady(game);
    const { width, height } = game.window();
    const { x, y } = buttonLayout(width, height).settings;
    game.fireAt('pointerdown', width - x, y);
    expect(game.opened.at(-1)).toBe('game-settings');
    expect(game.lifecycle.slice(-2)).toEqual(['sleep:training', 'launch:game-settings']);
    expect(game.fields()).toEqual([]);
  });

  it('TECH-138 clears a held finger and preserves exact clock time through repeated character visits', () => {
    const game = playInRoom(BOY_ANSWERS);
    fireArrow(game, 'pointerdown', 'left');
    game.run(352);
    for (let visit = 0; visit < 2; visit += 1) {
      const before = game.clock.totalMs();
      tapSettings(game, SECOND_FINGER);
      expect(game.lifecycle.slice(-2)).toEqual(['sleep:training', 'launch:character-setup']);
      game.run(1_600);
      expect(game.clock.totalMs()).toBe(before);
      tapReady(game);
      const back = person(game).left;
      game.run(160);
      expect(person(game).left).toBeCloseTo(back, 6);
      expect(game.clock.totalMs() - before).toBeCloseTo(160 / 3, 6);
    }
  });

  it('TECH-138 returns to the hall position after valid appearance and pet edits', () => {
    const game = gameAt(TRAINING, WIDE, { room: 'hall', from: 'kitchen', kimonoOn: true });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(BOY_ANSWERS));
    fireArrow(game, 'pointerdown', 'left');
    game.run(320);
    fireArrow(game, 'pointerup', 'left');
    const before = person(game);
    tapSettings(game);
    tapPicture(game, GIRL.key);
    tapPicture(game, PET_DOG.key);
    type(game, 1, 'Rex');
    tapReady(game);
    expect(game.room(), 'edits do not send the player home').toBe('hall');
    expect(person(game).left).toBeCloseTo(before.left, 6);
    expect(game.character()).toMatchObject({ gender: 'girl', pet: 'dog', petName: 'Rex' });
    expect(game.shown().some(({ texture }) => texture === PET_DOG_SITTING.key)).toBe(true);
  });

  it('TECH-138 keeps a partial club count through repeated edits including the youngest age', () => {
    const game = gameAt(TRAINING, IPAD_LANDSCAPE, { room: 'club', late: true, kimonoOn: true });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(BOY_ANSWERS));
    const counter = one(game.shown().filter(({ text }) => text === '0 / 100'), 'push-up counter');
    const hit = one(game.shown().filter(({ kind, interactive, x, y }) => kind === 'circle' && interactive && x === counter.x && y > counter.y), 'push-up button');
    for (let count = 0; count < 7; count += 1) game.fireAt('pointerdown', hit.x, hit.y);
    expect(counter.text).toBe('7 / 100');
    for (const age of [CHILD_AGE, AGE_MIN]) {
      tapSettings(game);
      tapAge(game, age);
      tapReady(game);
      expect(game.room()).toBe('club');
      expect(game.shown().some(({ text }) => text === '7 / 100')).toBe(true);
    }
  });

  it('TECH-138 retains open kitchen storage and a carried plate after editing', () => {
    const game = gameAt(TRAINING, IPAD_LANDSCAPE, { room: 'kitchen', from: 'hall', kimonoOn: true });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(BOY_ANSWERS));
    for (const part of ['wallCabinet', 'plate'] as const) {
      const hand = handPlace(part, IPAD_LANDSCAPE.width, IPAD_LANDSCAPE.height);
      for (let step = 0; step < 200; step += 1) {
        const body = bodyImage(game);
        const center = body.x + body.displayWidth / 2;
        if (Math.abs(center - hand.x) < 15) break;
        fireArrow(game, 'pointerdown', center < hand.x ? 'right' : 'left');
        game.run(32);
        fireArrow(game, 'pointerup', center < hand.x ? 'right' : 'left');
      }
      game.fireAt('pointerdown', hand.x, hand.y);
    }
    game.run(160);
    const inventory = (): string[] => game.shown()
      .filter(({ kind, texture }) => kind === 'image' && [KITCHEN_WALL_CABINET_OPEN, PLATE, BOY_GI].some(({ key }) => texture === key || texture === `room-${key}`))
      .map(({ texture }) => texture).sort();
    const before = inventory();
    expect(before).toEqual([KITCHEN_WALL_CABINET_OPEN.key, `room-${PLATE.key}`, `room-${BOY_GI.key}`].sort());
    tapSettings(game);
    tapReady(game);
    expect(game.room()).toBe('kitchen');
    expect(inventory(), 'open cabinet, carried plate and worn kimono').toEqual(before);
  });

  it('TECH-138 keeps a lift ride destination and elapsed time when the home floor changes', () => {
    const game = gameAt(TRAINING, IPAD_LANDSCAPE, { room: 'lift', from: 'ground', kimonoOn: true });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(BOY_ANSWERS));
    game.run(1_600);
    const before = game.clock.totalMs();
    tapSettings(game);
    tapAge(game, AGE_MIN);
    const floor = one(game.shown().filter(({ text }) => text === '5'), 'floor five');
    game.fireAt('pointerdown', floor.x, floor.y);
    tapReady(game);
    expect(game.room()).toBe('lift');
    expect(game.clock.totalMs()).toBe(before);
    game.run(2_000);
    expect(game.room(), 'original floor-three trip finishes without resetting its timer').toBe('corridor');
    expect(game.character()).toMatchObject({ age: AGE_MIN, floor: 5 });
  });
});
