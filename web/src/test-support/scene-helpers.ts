import EventEmitter from 'eventemitter3';
import type * as Phaser from 'phaser';
import { assert, expect, vi } from 'vitest';

import { BOY, BOY_MOVING_FRONT, BOY_MOVING_SIDE, CLUB_DOOR, CLUB_DOOR_OPEN, GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE, GIRL_SITTING } from '../assets';
import { type Character, CHARACTER_REGISTRY_KEY } from '../character';
import { GAME_AUDIO_KEY, GameAudio } from '../game-audio';
import { GAME_CLOCK_KEY, type GameClock } from '../game-clock';
import type { InventorySlot } from '../inventory';
import { loadInventory } from '../inventory-memory';
import { CharacterSetupScene } from '../scenes/character-setup';
import { ClockScene } from '../scenes/clock';
import { GameSettingsScene } from '../scenes/game-settings';
import { type Box } from '../scenes/room-geometry';
import { inventoryButtonPlace, inventoryLayout } from '../scenes/inventory-bar';
import { CHARACTER_SETUP_SCENE_KEY } from '../scenes/scene-keys';
import { type ButtonName, buttonLayout, handButtonName, handPlace, type RoomName, TrainingScene } from '../scenes/training';
import { TEXTS } from '../texts';
import { type Node, startActualGame } from './combined-game';
import { boxOf, expectPicture, FakeGame, type HandName, type Picture, type Point, type Shown, tapHand, TOLERANCE, use, type WindowSize } from './fake-game';
import { clockAt, nativeHud } from './native-hud';

export const HELLO_KA = 'გამარჯობა! მოდი ვარჯიშზე!';
export const START_TRAINING = {
  ka: 'ვიწყებთ ვარჯიშს!',
  ru: 'Начинаем тренировку!',
  uk: 'Починаємо тренування!',
  en: "Let's start the training!",
} as const;
export const EVERYBODY = 5;

// in the square frame in which a person is drawn
export const PERSON_FRAME = 400;

const FRAME_MS = 40;
// longer than the warm-up of the slowest player in the widest window
const LONGEST_WARM_UP_MS = 120_000;
// nobody comes in: no warm-up to wait for
const NOBODY_COMES_MS = 20_000;

const BODIES = [GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE, BOY, BOY_MOVING_FRONT, BOY_MOVING_SIDE];

type Options = { readonly late?: boolean; readonly player?: Partial<Character>; readonly size?: WindowSize; readonly hasSounds?: boolean };

// the player comes into the club on a Tuesday, at 11:00 when late, else at 9:00
export function comeIn({ late = false, player, size, hasSounds }: Options = {}): FakeGame {
  return new FakeGame(
    { room: 'club', from: 'clubStreet', kimonoOn: true, ...(late ? { late } : {}) },
    { clock: clockAt('tuesday', late ? 11 : 9), player, size, hasSounds },
  );
}

// of the player's character and of the other people; not of the trainer
export function people(game: Pick<FakeGame, 'pictures'>): readonly Shown[] {
  return BODIES.flatMap((picture) => game.pictures(picture));
}

export function isTrainingStarted(game: Pick<FakeGame, 'texts'>): boolean {
  return Object.values(START_TRAINING).some((words) => game.texts().includes(words));
}

// up to the phrase that ends the warm-up
export function runWarmUp(game: FakeGame, onFrame: () => void = () => undefined, frameMs = FRAME_MS): void {
  for (let passed = 0; passed < LONGEST_WARM_UP_MS && !isTrainingStarted(game); passed += frameMs) {
    if (passed > NOBODY_COMES_MS && people(game).length < 2) {
      return;
    }
    game.run(frameMs, frameMs);
    onFrame();
  }
}

// a point of the frame of a person, also of a turned one, in the window
export function inWindow({ x, y, angle, displayWidth }: Pick<Shown, 'x' | 'y' | 'angle' | 'displayWidth'>, point: Point): Point {
  const unit = displayWidth / PERSON_FRAME;
  const turn = (angle * Math.PI) / 180;
  return {
    x: x + unit * (point.x * Math.cos(turn) - point.y * Math.sin(turn)),
    y: y + unit * (point.x * Math.sin(turn) + point.y * Math.cos(turn)),
  };
}

// the shortest way from one angle to the next, where a full turn is the same angle again
export function turnBetween(from: number, to: number, fullTurn: number): number {
  const way = (((to - from) % fullTurn) + fullTurn) % fullTurn;
  return way > fullTurn / 2 ? way - fullTurn : way;
}

// how many times a path goes around the middle of its extent: clockwise on the screen is positive
export function roundsOf(path: readonly Point[]): number {
  const xs = path.map(({ x }) => x);
  const ys = path.map(({ y }) => y);
  const radiusX = (Math.max(...xs) - Math.min(...xs)) / 2;
  const radiusY = (Math.max(...ys) - Math.min(...ys)) / 2;
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const angles = path.map(({ x, y }) => Math.atan2((y - top) / radiusY - 1, (x - left) / radiusX - 1));
  return angles.reduce((sum, angle, index) => sum + turnBetween(angles[index - 1] ?? angle, angle, 2 * Math.PI), 0) / (2 * Math.PI);
}

type Handler = (...args: unknown[]) => void;
type Field = { value: string; fire: () => void };
type SceneState = { shown: Shown[]; fields: Field[]; handlers: Map<string, Handler[]>; active: boolean };
const SETTINGS_PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };
const SETTINGS_SIZE = { width: 1180, height: 820 };
const FINGER = { id: 1, isDown: true };

function fluent<T extends object>(target: T): T {
  const self: T = new Proxy(target, { get: (own, key) => key in own || key === 'then' ? Reflect.get(own, key) : () => self });
  return self;
}

class SpeechVoice extends EventEmitter {
  isPlaying = false;
  isPaused = false;
  pendingRemove = false;
  remainingMs = 1_000;
  plays = 0;
  resumes = 0;
  constructor(readonly key: string, readonly loop: boolean, private readonly effects: string[]) { super(); }
  play(): boolean {
    this.isPlaying = true;
    this.isPaused = false;
    this.remainingMs = 1_000;
    this.plays += 1;
    if (!this.loop) this.effects.push(this.key);
    return true;
  }
  pause(): boolean {
    if (!this.isPlaying) return false;
    this.isPlaying = false; this.isPaused = true; return true;
  }
  resume(): boolean {
    if (!this.isPaused || this.pendingRemove) return false;
    this.isPlaying = true; this.isPaused = false; this.resumes += 1; return true;
  }
  stop(): boolean { this.isPlaying = false; this.isPaused = false; return true; }
  destroy(): void {
    if (this.pendingRemove) return;
    this.stop(); this.emit('destroy', this); this.removeAllListeners(); this.pendingRemove = true;
  }
  advance(ms: number): void {
    if (!this.isPlaying || this.loop) return;
    this.remainingMs -= ms;
    if (this.remainingMs <= 0) { this.isPlaying = false; this.emit('complete', this); }
  }
}

type SceneData = NonNullable<Parameters<TrainingScene['create']>[0]> & { readonly resumeTraining?: boolean };
type SettingsOptions = {
  readonly roomData?: SceneData;
  readonly player?: Partial<Omit<Character, 'pet' | 'petName'>>;
  readonly allowTravel?: boolean;
  readonly initialSetup?: boolean;
  readonly savedRecords?: Readonly<Record<string, string>>;
};

export function comeInWithSettings(language: keyof typeof START_TRAINING = 'ka', options: SettingsOptions = {}) {
  const player: Character = { ...SETTINGS_PLAYER, ...options.player };
  const storage = new Map([['gladius.character', JSON.stringify(player)], ['gladius.language', language]]);
  for (const [key, value] of Object.entries(options.savedRecords ?? {})) storage.set(key, value);
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
  vi.stubGlobal('document', { createElement: () => {
    let input: Handler = () => undefined;
    return { value: '', style: {}, blur: () => undefined,
      addEventListener: (event: string, handler: Handler) => { if (event === 'input') input = handler; }, fire: () => input() };
  } });
  const training = new TrainingScene();
  const scenes = new Map<string, TrainingScene | CharacterSetupScene | GameSettingsScene>([
    ['training', training], ['character-setup', new CharacterSetupScene()], ['game-settings', new GameSettingsScene()],
  ]);
  const states = new Map<string, SceneState>();
  const urls = new Map<string, string>();
  const loaded = new Set<string>();
  const effects: string[] = [];
  const voices: SpeechVoice[] = [];
  const sound = Object.assign(new EventEmitter(), {
    locked: false,
    add: (key: string, config?: { loop?: boolean }) => {
      expect(loaded.has(key), `decoded sound ${key}`).toBe(true);
      const voice = new SpeechVoice(key, config?.loop ?? false, effects);
      voices.push(voice);
      return voice;
    },
    remove: (voice: SpeechVoice) => { if (!voices.includes(voice)) return false; voice.destroy(); return true; },
  });
  const cache = { audio: { exists: (key: string) => loaded.has(key) } };
  const audio = new GameAudio({ sound, cache } as unknown as Pick<Phaser.Game, 'sound' | 'cache'>);
  const transitions: string[] = [];
  const launches: { key: string; data: { readonly resumeTraining?: boolean } | undefined }[] = [];
  const starts: { key: string; data: SceneData | undefined }[] = [];
  const registry = new Map<string, unknown>([
    [CHARACTER_REGISTRY_KEY, player],
    [GAME_AUDIO_KEY, audio],
  ]);
  const registryApi = { get: (key: string) => registry.get(key), set: (key: string, value: unknown) => registry.set(key, value), has: (key: string) => registry.has(key) };
  let current = 'training';
  let room: RoomName = options.roomData?.room ?? 'club';
  let time = 0;
  let next: (() => void) | undefined;
  let updateHud = (): void => undefined;
  const resizeListeners = new Set<(size: { width: number; height: number }) => void>();
  const scale = {
    ...SETTINGS_SIZE,
    on: (event: string, listener: (size: { width: number; height: number }) => void) => { if (event === 'resize') resizeListeners.add(listener); },
    off: (event: string, listener: (size: { width: number; height: number }) => void) => { if (event === 'resize') resizeListeners.delete(listener); },
  };
  const state = (key: string): SceneState => states.get(key) ?? expect.fail(`missing scene ${key}`);
  const shown = (key = current): Shown[] => state(key).shown.filter(({ visible }) => visible).sort((a, b) => a.depth - b.depth);
  const objects = (key: string) => {
    const draw = (kind: Shown['kind'], x = 0, y = 0, width = 1, height = 1, content = ''): object => {
      const node: Shown = { kind, key: kind === 'image' ? content : '', text: kind === 'text' ? content : '', x, y,
        displayWidth: width, displayHeight: height, originX: 0.5, originY: 0.5, fontSize: 24,
        angle: 0, alpha: 1, depth: 0, visible: true, interactive: false, colors: [], listeners: [] };
      state(key).shown.push(node);
      const set = (changes: Partial<Shown>): object => Object.assign(node, changes) && object;
      Object.defineProperty(node, 'width', { get: () => node.displayWidth });
      Object.defineProperty(node, 'height', { get: () => node.displayHeight });
      const object: object = fluent(Object.assign(node, {
        setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
        setPosition: (x: number, y: number) => set({ x, y }), setX: (x: number) => set({ x }), setY: (y: number) => set({ y }),
        setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
        setAngle: (angle: number) => set({ angle }), setDepth: (depth: number) => set({ depth }),
        setTexture: (key: string) => set({ key }), setText: (text: string) => set({ text }),
        setVisible: (visible: boolean) => set({ visible }), setAlpha: (alpha: number) => set({ alpha }),
        setInteractive: () => set({ interactive: true }), disableInteractive: () => set({ interactive: false }),
        destroy: () => set({ visible: false, interactive: false }),
        on: (event: string, handler: Handler, context?: unknown) => node.listeners.push({ event, handler, context }) && object,
      }));
      return object;
    };
    return {
      image: (x: number, y: number, key: string) => draw('image', x, y, 1, 1, key),
      text: (x: number, y: number, words: string) => draw('text', x, y, 100, 24, words),
      circle: (x: number, y: number, radius: number) => draw('circle', x, y, 2 * radius, 2 * radius),
      rectangle: (x: number, y: number, width: number, height: number) => draw('rectangle', x, y, width, height),
      graphics: () => draw('graphics'), triangle: () => draw('triangle'),
      container: () => {
        const children: { destroy: () => void }[] = [];
        const object: object = fluent({
          add: (nodes: { destroy: () => void } | readonly { destroy: () => void }[]) => { children.push(...(Array.isArray(nodes) ? nodes : [nodes])); return object; },
          destroy: () => { for (const child of children) child.destroy(); children.length = 0; },
        });
        return object;
      },
      dom: (_x: number, _y: number, field: Field) => { state(key).fields.push(field); return fluent({}); },
    };
  };
  const emit = (key: string, event: string): void => { for (const handler of [...(state(key).handlers.get(event) ?? [])]) handler(); };
  const open = (key: string, data?: SceneData): void => {
    const scene = scenes.get(key) ?? expect.fail(`unknown scene ${key}`);
    states.set(key, { shown: [], fields: [], handlers: new Map(), active: true });
    current = key;
    const handlers = state(key).handlers;
    Object.assign(scene, {
      add: objects(key), registry: registryApi, scale, input: fluent({}), tweens: fluent({}),
      cameras: { main: { setBackgroundColor: vi.fn().mockReturnThis() } },
      cache, sound,
      load: fluent({ svg: (key: string, url: string) => urls.set(key, url), audio: (key: string) => loaded.add(key) }),
      events: {
        on: (event: string, handler: Handler) => handlers.set(event, [...(handlers.get(event) ?? []), handler]),
        off: (event: string, handler: Handler) => handlers.set(event, (handlers.get(event) ?? []).filter((other) => other !== handler)),
        once: (event: string, handler: Handler) => {
          const once = () => { handlers.set(event, (handlers.get(event) ?? []).filter((other) => other !== once)); handler(); };
          handlers.set(event, [...(handlers.get(event) ?? []), once]);
        },
      },
      scene: {
        sleep: () => { transitions.push(`sleep:${key}`); state(key).active = false; emit(key, 'sleep'); },
        launch: (other: string, data?: { resumeTraining?: boolean }) => { launches.push({ key: other, data }); transitions.push(`launch:${other}`); next = () => open(other, data); },
        wake: (other: string) => { transitions.push(`wake:${other}`); next = () => { current = other; state(other).active = true; emit(other, 'wake'); }; },
        stop: () => { transitions.push(`stop:${key}`); emit(key, 'shutdown'); states.delete(key); },
        start: (other: string, data?: SceneData) => {
          if (!options.initialSetup || key !== 'character-setup' || other !== 'training') {
            expect.fail('only initial Done may start training; settings must retain the existing scene');
          }
          starts.push({ key: other, data });
          transitions.push(`start:${other}`);
          next = () => { emit(key, 'shutdown'); states.delete(key); open(other, data); };
        },
        restart: (data?: SceneData) => {
          if (!options.allowTravel) expect.fail('settings must not restart training');
          transitions.push('restart:training');
          next = () => { emit(key, 'shutdown'); open(key, data); };
        },
      },
    });
    if (scene === training) {
      const hud = nativeHud(training);
      Object.assign(training, { scene: hud.plugin });
      updateHud = hud.update;
    }
    if ('preload' in scene) scene.preload();
    if (scene instanceof TrainingScene) { room = data?.room ?? 'club'; scene.create(data); }
    else if (scene instanceof CharacterSetupScene) scene.create(data);
    else scene.create();
  };
  states.set('clock', { shown: [], fields: [], handlers: new Map(), active: true });
  const overlay = new ClockScene();
  Object.assign(overlay, { add: objects('clock'), registry: registryApi, scale,
    scene: { isActive: (key: string) => states.get(key)?.active === true } });
  overlay.create();
  const clock = registry.get(GAME_CLOCK_KEY) as GameClock;
  if (options.initialSetup) {
    expect(options.roomData, 'initial setup receives no test-supplied gameplay transition').toBeUndefined();
    open('character-setup');
  } else {
    clock.run(25 * 60 * 3_000);
    open('training', { room: 'club', from: 'clubStreet', kimonoOn: true, ...options.roomData });
  }
  const fire = (node: Shown, event = 'pointerdown'): void => {
    for (const listener of node.listeners.filter((listener) => listener.event === event)) listener.handler.call(listener.context, FINGER, 0, 0, { stopPropagation: () => undefined });
    const action = next; next = undefined; action?.();
  };
  const tap = ({ x, y }: Point, event = 'pointerdown'): void => {
    const control = shown().filter((node) => node.interactive && Math.abs(x - node.x) <= node.displayWidth / 2 && Math.abs(y - node.y) <= node.displayHeight / 2).at(-1);
    fire(control ?? expect.fail(`no control at ${x},${y}`), event);
  };
  const run = (ms: number): void => {
    for (let elapsed = 0; elapsed < ms;) {
      const delta = Math.min(FRAME_MS, ms - elapsed); elapsed += delta; time += delta;
      for (const voice of [...voices]) voice.advance(delta);
      overlay.update(time, delta);
      if (states.get('training')?.active) training.update(time, delta);
      updateHud();
      const action = next; next = undefined; action?.();
    }
  };
  const button = (name: keyof ReturnType<typeof buttonLayout>): Shown => {
    const { x, y } = buttonLayout(scale.width, scale.height)[name];
    return shown().find((node) => node.kind === 'circle' && node.interactive && node.x === x && node.y === y) ?? expect.fail(`no ${name}`);
  };
  return {
    run, tap, effects, voices, launches, starts, transitions, clock, window: scale, storage,
    room: () => room,
    resize: (size: { width: number; height: number }) => { Object.assign(scale, size); for (const listener of [...resizeListeners]) listener(size); },
    current: () => current,
    shown: () => shown(),
    character: () => registry.get(CHARACTER_REGISTRY_KEY),
    texts: () => shown('training').filter(({ kind }) => kind === 'text').map(({ text }) => text),
    pictures: ({ url }: { readonly url: string }): Shown[] => shown('training').filter((node) => node.kind === 'image' && urls.get(node.key) === url),
    bodies: () => shown('training').filter(({ kind, key }) => kind === 'image' && /^room-(boy|girl)(-moving-(front|side))?$/.test(key)),
    noticeWords: () => shown('clock').filter((node) => node.kind === 'text' && Object.values(TEXTS[language].notices).includes(node.text)).map(({ text }) => text),
    button: (name: keyof ReturnType<typeof buttonLayout>) => fire(button(name)),
    holdButton: (name: ButtonName, ms: number) => { const node = button(name); fire(node); run(ms); fire(node, 'pointerup'); },
    words: (text: string, event = 'pointerdown') => { const label = shown().find((node) => node.kind === 'text' && node.text === text) ?? expect.fail(`no text ${text}`); tap(label, event); },
    picture: (key: string) => { const picture = shown().find((node) => node.kind === 'image' && node.key === key) ?? expect.fail(`no picture ${key}`); tap(picture); },
    field: (index: number, value: string) => { const field = state(current).fields[index] ?? expect.fail(`no field ${index}`); field.value = value; field.fire(); },
    useHand: (part: Parameters<typeof handPlace>[0]) => {
      const hand = handPlace(part, scale.width, scale.height);
      for (let step = 0; step < 300; step += 1) {
        if (shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - hand.x, node.y - hand.y) < 0.5)) { tap(hand); return; }
        const body = shown().find(({ kind, key }) => kind === 'image' && /^room-(boy|girl)(-moving-(front|side))?$/.test(key)) ?? expect.fail(`no body while approaching ${part}`);
        const arrow = button(body.x + body.displayWidth / 2 < hand.x ? 'right' : 'left');
        fire(arrow); run(40); fire(arrow, 'pointerup');
      }
      expect.fail(`never reached ${part}`);
    },
  };
}

export const KB_FRAME_MS = 20;

const WINDOW = { width: 1180, height: 820 };
const KB_TOLERANCE = 0.5;
const LONGEST_WALK_MS = 10_000;
// a jump goes far higher than a step of a walk, in window pixels
const JUMP_HEIGHT = 30;
// a held key repeats after this time, and then this often
const REPEAT_DELAY_MS = 500;
const REPEAT_MS = 40;
const KB_FINGER = { id: 1, pointerId: 11 };
const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };

type KbRoomData = NonNullable<Parameters<TrainingScene['create']>[0]>;
type KbHandler = (...args: unknown[]) => void;
type KbListener = { readonly event: string; readonly handler: KbHandler; readonly context: unknown };
type KbPoint = { readonly x: number; readonly y: number };
type KbPicture = { readonly key: string; readonly url: string };

export type KeyCode = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'Space' | 'MetaLeft';

type KeyEvent = { readonly type: 'keydown' | 'keyup'; readonly code: KeyCode };

const KEY_NAMES: Readonly<Partial<Record<KeyCode, string>>> = { Space: ' ', MetaLeft: 'Meta' };

export type KeyOptions = {
  // the element that has the focus
  readonly tagName?: string;
  readonly altKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
};

export type Place = { readonly x: number; readonly y: number; readonly angle: number };

type KbShown = {
  readonly kind: 'image' | 'circle' | 'rectangle' | 'other';
  name?: string;
  key: string;
  text: string;
  fontSize: number;
  x: number;
  y: number;
  originX: number;
  originY: number;
  displayWidth: number;
  displayHeight: number;
  angle: number;
  depth: number;
  visible: boolean;
  interactive: boolean;
  readonly listeners: KbListener[];
};

// any method these tests do not check returns the same object, so a chain of calls goes on
function kbWithFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// with no other methods: the keys of the game must not need them
class FakeEmitter {
  private listeners: KbListener[] = [];

  on(event: string, handler: KbHandler, context?: unknown): this {
    this.listeners.push({ event, handler, context });
    return this;
  }

  off(event: string, handler?: KbHandler): this {
    this.listeners = this.listeners.filter((listener) => listener.event !== event || (handler !== undefined && listener.handler !== handler));
    return this;
  }

  removeAllListeners(): this {
    this.listeners = [];
    return this;
  }

  emit(event: string, ...args: readonly unknown[]): void {
    for (const { handler, context } of this.listeners.filter((listener) => listener.event === event)) {
      handler.call(context, ...args);
    }
  }
}

function kbGameObject(shown: KbShown): object {
  const { displayWidth: ownWidth, displayHeight: ownHeight } = shown;
  const set = (changes: Partial<KbShown>): object => Object.assign(shown, changes) && self;
  Object.defineProperty(shown, 'width', { get: () => shown.displayWidth });
  Object.defineProperty(shown, 'height', { get: () => shown.displayHeight });
  const self: object = kbWithFallback(
    Object.assign(shown, {
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setPosition: (x = 0, y = x) => set({ x, y }),
      setX: (x: number) => set({ x }),
      setY: (y: number) => set({ y }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setSize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setScale: (x: number, y = x) => set({ displayWidth: x * ownWidth, displayHeight: y * ownHeight }),
      setAngle: (angle = 0) => set({ angle }),
      setDepth: (depth = 0) => set({ depth }),
      setVisible: (visible: boolean) => set({ visible }),
      setInteractive: () => set({ interactive: true }),
      setName: (name: string) => set({ name }),
      setText: (text: string | number) => set({ text: String(text) }),
      setFontSize: (size: string | number) => set({ fontSize: Number.parseFloat(String(size)) }),
      setTexture: (key: string) => set({ key }),
      destroy: () => set({ visible: false, interactive: false }),
      on: (event: string, handler: KbHandler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
    }),
  );
  return self;
}

// the training screen as Phaser runs it: a restart takes effect after the frame, and drops the listeners of the keyboard
export class FakeKeyboardGame {
  // the rooms opened after the first one
  readonly opened: (RoomName | undefined)[] = [];
  // the key events that the game kept from the browser
  readonly prevented: KeyCode[] = [];
  private readonly scene = new TrainingScene();
  private readonly keyboard = new FakeEmitter();
  private readonly gameEvents = new FakeEmitter();
  private readonly urls = new Map<string, string>();
  private objects: KbShown[] = [];
  private shutdownListeners: KbHandler[] = [];
  private lifecycleListeners = new Map<string, Handler[]>();
  private active = true;
  private updateHud = (): void => undefined;
  private passedMs = 0;
  private isRestarting = false;
  private startedScreen: string | undefined;
  // of this frame
  private keyQueue: KeyEvent[] = [];
  private lastKeyEvent: KeyEvent | undefined;
  private readonly player: Character;

  constructor(private data: KbRoomData, age = PLAYER.age) {
    this.player = { ...PLAYER, age };
    this.open();
  }

  private open(): void {
    this.objects = [];
    this.active = true;
    this.lifecycleListeners = new Map();
    const listen = (event: string, handler: KbHandler): void => {
      if (event === 'shutdown') {
        this.shutdownListeners.push(handler);
      }
      this.lifecycleListeners.set(event, [...(this.lifecycleListeners.get(event) ?? []), handler]);
    };
    Object.assign(this.scene, {
      scale: kbWithFallback({ ...WINDOW }),
      events: kbWithFallback({ on: listen, once: listen }),
      add: kbWithFallback({
        image: (x: number, y: number, key: string) => this.draw('image', { x, y, key }),
        circle: (x = 0, y = 0, radius = 128) => this.draw('circle', { x, y, displayWidth: 2 * radius, displayHeight: 2 * radius }),
        rectangle: (x = 0, y = 0, width = 128, height = 128) => this.draw('rectangle', { x, y, displayWidth: width, displayHeight: height }),
        triangle: (x = 0, y = 0) => this.draw('other', { x, y }),
        graphics: () => this.draw('other', {}),
        text: (x: number, y: number, text: string) => this.draw('other', { x, y, text }),
      }),
      load: kbWithFallback({ svg: (key: string, url: string) => this.urls.set(key, url) }),
      cache: { audio: { exists: () => false } },
      sound: kbWithFallback({}),
      input: { keyboard: this.keyboard },
      game: { events: this.gameEvents },
      scene: kbWithFallback({
        start: (key: string) => {
          this.startedScreen = key;
        },
        sleep: () => {
          this.active = false;
          for (const handler of this.lifecycleListeners.get('sleep') ?? []) handler();
        },
        launch: (key: string) => { this.startedScreen = key; },
        restart: (next?: KbRoomData) => {
          this.opened.push(next?.room);
          this.data = next ?? this.data;
          this.isRestarting = true;
        },
      }),
      registry: { get: (key: string) => (key === CHARACTER_REGISTRY_KEY ? this.player : undefined) },
    });
    const hud = nativeHud(this.scene);
    Object.assign(this.scene, { scene: hud.plugin });
    this.updateHud = hud.update;
    this.scene.init(this.data);
    this.scene.preload();
    this.scene.create(this.data);
  }

  private draw(kind: KbShown['kind'], own: Partial<KbShown>): object {
    const shown: KbShown = {
      kind,
      key: '',
      text: '',
      fontSize: 16,
      x: 0,
      y: 0,
      originX: 0.5,
      originY: 0.5,
      displayWidth: 1,
      displayHeight: 1,
      angle: 0,
      depth: 0,
      visible: true,
      interactive: false,
      listeners: [],
      ...own,
    };
    this.objects.push(shown);
    return kbGameObject(shown);
  }

  get room(): RoomName | undefined {
    return this.data.room;
  }

  run(ms: number): void {
    for (let passed = 0; passed < ms; passed += KB_FRAME_MS) {
      this.passedMs += KB_FRAME_MS;
      if (this.active) this.scene.update(this.passedMs, KB_FRAME_MS);
      this.updateHud();
      this.keyQueue = [];
      if (this.isRestarting) {
        this.isRestarting = false;
        this.shutDown();
        this.open();
      }
    }
  }

  private shutDown(): void {
    const leaving = this.shutdownListeners;
    this.shutdownListeners = [];
    for (const handler of leaving) {
      handler();
    }
    this.keyboard.removeAllListeners();
  }

  // opens the setup screen with its button, and comes back with "Готово"
  visitSetup(inSetup: () => void): void {
    this.tap(buttonLayout(WINDOW.width, WINDOW.height).settings);
    expect(this.startedScreen, 'the screen after a tap on the settings').toBe(CHARACTER_SETUP_SCENE_KEY);
    this.keyQueue = [];
    inSetup();
    this.keyQueue = [];
    this.active = true;
    for (const handler of this.lifecycleListeners.get('wake') ?? []) handler();
    this.updateHud();
  }

  // how often the character jumps in this time
  jumpsIn(ms: number, floorY = this.place().y): number {
    let jumps = 0;
    let wasUp = false;
    for (let passed = 0; passed < ms; passed += KB_FRAME_MS) {
      this.run(KB_FRAME_MS);
      const isUp = this.place().y < floorY - JUMP_HEIGHT;
      jumps += isUp && !wasUp ? 1 : 0;
      wasUp = isUp;
    }
    return jumps;
  }

  keyDown(code: KeyCode, options: KeyOptions = {}): void {
    this.emitKey('keydown', code, options, false);
  }

  // a key that the player keeps down fires again and again
  repeatKey(code: KeyCode, options: KeyOptions = {}): void {
    this.emitKey('keydown', code, options, true);
  }

  keyUp(code: KeyCode, options: KeyOptions = {}): void {
    this.emitKey('keyup', code, options, false);
  }

  holdKey(code: KeyCode, ms: number, options: KeyOptions = {}): void {
    this.keyDown(code, options);
    this.run(Math.min(ms, REPEAT_DELAY_MS));
    for (let passed = REPEAT_DELAY_MS; passed < ms; passed += REPEAT_MS) {
      this.repeatKey(code, options);
      this.run(REPEAT_MS);
    }
    this.keyUp(code, options);
  }

  tapKey(code: KeyCode, options: KeyOptions = {}): void {
    this.keyDown(code, options);
    this.keyUp(code, options);
  }

  loseFocus(): void {
    this.gameEvents.emit('blur');
  }

  private emitKey(event: 'keydown' | 'keyup', code: KeyCode, { tagName = 'BODY', ...modifiers }: KeyOptions, repeat: boolean): void {
    const keyEvent = {
      type: event,
      code,
      key: KEY_NAMES[code] ?? code,
      repeat,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      ...modifiers,
      target: { tagName },
      preventDefault: () => this.prevented.push(code),
    };
    // as in Phaser, each event goes through the queue of the whole frame again, and only the event given last is left out
    this.keyQueue.push(keyEvent);
    for (const queued of [...this.keyQueue]) {
      if (queued !== this.lastKeyEvent) {
        this.lastKeyEvent = queued;
        this.keyboard.emit(queued.type, queued);
      }
    }
  }

  private shown(): readonly KbShown[] {
    return this.objects.filter(({ visible }) => visible).sort((a, b) => a.depth - b.depth);
  }

  isPictureShown({ url }: KbPicture): boolean {
    return this.shown().some(({ kind, key }) => kind === 'image' && this.urls.get(key) === url);
  }

  isTextShown(words: string): boolean {
    return this.shown().some(({ text }) => text === words);
  }

  isHandShown(part: HandName): boolean {
    const { x, y } = this.hand(part);
    return this.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= KB_TOLERANCE);
  }

  hand(part: HandName): KbPoint {
    if (this.room === 'club' && part === 'door') {
      const doors = this.shown().filter(({ kind, key }) => kind === 'image'
        && [CLUB_DOOR.url, CLUB_DOOR_OPEN.url].includes(this.urls.get(key) ?? ''));
      expect(doors, 'one projected club exit').toHaveLength(1);
      const door = doors[0];
      if (door === undefined) return expect.fail('the rendered club exit must exist');
      return { x: door.x + (0.5 - door.originX) * door.displayWidth, y: door.y + (0.5 - door.originY) * door.displayHeight };
    }
    return handPlace(part, WINDOW.width, WINDOW.height);
  }

  private body(): KbShown {
    const urls = [GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE, GIRL_SITTING].map(({ url }) => url);
    const body = this.objects.find(({ visible, kind, key }) => visible && kind === 'image' && urls.includes(this.urls.get(key) ?? ''));
    return body ?? expect.fail(`no character in the room "${this.room}"`);
  }

  // of the corner of the character's picture
  place(): Place {
    const { x, y, angle } = this.body();
    return { x, y, angle };
  }

  // the middle of a standing character
  middleX(): number {
    const { x, displayWidth } = this.body();
    return x + displayWidth / 2;
  }

  // as in Phaser, only the object in front takes a touch
  private fire({ x, y }: KbPoint, events: readonly string[]): void {
    const target = this.shown()
      .filter((shown) => shown.interactive && covers(shown, { x, y }))
      .at(-1);
    for (const { handler, context } of target?.listeners.filter(({ event }) => events.includes(event)) ?? []) {
      handler.call(context, KB_FINGER, 0, 0, { stopPropagation: () => undefined });
    }
  }

  tap(point: KbPoint): void {
    this.fire(point, ['pointerdown']);
    this.fire(point, ['pointerup', 'pointerout']);
  }

  // on the round buttons, to this place or as far as the character can go
  walkToX(goalX: number): void {
    const name = goalX < this.middleX() ? 'left' : 'right';
    const button = buttonLayout(WINDOW.width, WINDOW.height)[name];
    this.fire(button, ['pointerdown']);
    for (let passed = 0; passed < LONGEST_WALK_MS && this.middleX() < goalX === (name === 'right'); passed += KB_FRAME_MS) {
      this.run(KB_FRAME_MS);
    }
    this.fire(button, ['pointerup', 'pointerout']);
    this.run(KB_FRAME_MS);
  }

  walkTo(part: HandName): void {
    if (this.room === 'club' && part === 'door') {
      const name = this.hand(part).x < this.middleX() ? 'left' : 'right';
      const button = buttonLayout(WINDOW.width, WINDOW.height)[name];
      this.fire(button, ['pointerdown']);
      for (let passed = 0; passed < LONGEST_WALK_MS && !this.isHandShown(part); passed += KB_FRAME_MS) this.run(KB_FRAME_MS);
      this.fire(button, ['pointerup', 'pointerout']);
      this.run(KB_FRAME_MS);
    } else {
      this.walkToX(this.hand(part).x);
    }
    expect(this.isHandShown(part), `${this.room}: the hand of the ${part}`).toBe(true);
  }
}

function covers({ kind, x, y, originX, originY, displayWidth, displayHeight }: KbShown, point: KbPoint): boolean {
  if (kind === 'circle') {
    return Math.hypot(point.x - x, point.y - y) <= displayWidth / 2;
  }
  const left = x - originX * displayWidth;
  const top = y - originY * displayHeight;
  return point.x >= left && point.x <= left + displayWidth && point.y >= top && point.y <= top + displayHeight;
}

export const PHONE = { item: 'phone', sourceId: 'bedroom.bedsideTable.phone' } as const;
export const COOKIES = { item: 'cookies', sourceId: 'bedroom.bedsideTable.cookies' } as const;
export const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
export const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
export type Game = ReturnType<typeof startActualGame>;

export function readSaved(record: unknown) {
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(record) });
  return loadInventory();
}

export function ride(data: Parameters<typeof startActualGame>[0] = {}) {
  const inventory = readSaved({ slots: [PLATE, null, PHONE, null], selected: 2 });
  return startActualGame({ room: 'firstTrain', from: 'varketili', inventory, ...data });
}

type InventoryView = { readonly window: { readonly width: number; readonly height: number }; readonly shown: () => readonly Node[] };

function isSlotShown(game: InventoryView, box: Box): boolean {
  return game.shown().some((node) => node.kind === 'rectangle' && node.interactive
    && Math.abs(node.x - (box.x + box.width / 2)) < 0.5 && Math.abs(node.y - (box.y + box.height / 2)) < 0.5
    && Math.abs(node.displayWidth - box.width) < 0.5);
}

export function inventoryButton(game: InventoryView): Node | undefined {
  const place = inventoryButtonPlace(game.window.width, game.window.height);
  if (place === undefined) return undefined;
  return game.shown().find((node) => node.kind === 'circle' && node.interactive
    && Math.abs(node.x - place.x) < 0.5 && Math.abs(node.y - place.y) < 0.5);
}

export function openInventoryCard(game: InventoryView & { readonly tap: (point: Point) => void }): void {
  const first = inventoryLayout(game.window.width, game.window.height)[0];
  const button = inventoryButton(game);
  if (first === undefined || button === undefined || isSlotShown(game, first)) return;
  game.tap({ x: button.x, y: button.y });
}

export function closeInventoryCard(game: InventoryView & { readonly tap: (point: Point) => void }): void {
  const first = inventoryLayout(game.window.width, game.window.height)[0];
  const button = inventoryButton(game);
  if (first === undefined || button === undefined || !isSlotShown(game, first)) return;
  game.tap({ x: button.x, y: button.y });
}

export function slot(game: Game, index: InventorySlot): void {
  openInventoryCard(game);
  const box = inventoryLayout(game.window.width, game.window.height)[index];
  assert(box !== undefined);
  game.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
}

export function bedsidePhone(game: Game) {
  const phone = game.pictures('room-phone').find((node) => node.depth !== game.body().depth);
  assert(phone !== undefined, 'the actual open bedside table supplies a phone picture');
  const point = { x: phone.x + (0.5 - phone.originX) * phone.displayWidth, y: phone.y + (0.5 - phone.originY) * phone.displayHeight };
  for (let step = 0; step < 300; step += 1) {
    const hand = game.shown().find((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - point.x, node.y - point.y) < 1);
    if (hand !== undefined) return { phone, point, hand };
    const body = game.body();
    game.holdKey(body.x + (0.5 - body.originX) * body.displayWidth < point.x ? 'ArrowRight' : 'ArrowLeft', 40);
  }
  expect.fail('the phone has its own reachable nearby hand');
}

const PHONE_FRAME_MS = 20;
const WALK_MS = 300;
// the water and the foam show, and are gone
const WASHING_MS = 500;
const WASHED_MS = 4_000;

function placeOf(game: FakeGame, picture: Picture): Point {
  const [box] = expectPicture(game, picture).map(boxOf);
  return box === undefined ? { x: 0, y: 0 } : { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

// the thing lies under its hand, a tap gives it to the character, and the next one puts it back
export function expectTakes(game: FakeGame, item: HandName, picture: Picture): void {
  const { width, height } = game.window;
  const hand = handPlace(item, width, height);
  const isInPlace = (): boolean => {
    const { x, y } = placeOf(game, picture);
    return Math.hypot(x - hand.x, y - hand.y) <= hand.radius;
  };
  expect(isInPlace(), `the ${item} under its hand`).toBe(true);

  use(game, item);
  const before = placeOf(game, picture);
  const away = hand.x < width / 2 ? 'right' : 'left';
  game.holdButton(away, WALK_MS);
  const way = placeOf(game, picture).x - before.x;
  expect(away === 'right' ? way : -way, `the way of the ${item} in the hand`).toBeGreaterThan(1);

  use(game, item);
  expect(isInPlace(), `the ${item} put back`).toBe(true);
}

// sits down on a thing and stands up where it stood
export function expectSits(game: FakeGame, part: HandName): void {
  const stood = game.bodyMiddle();
  tapHand(game, part);
  expectPicture(game, GIRL_SITTING);
  expectPicture(game, GIRL, 0);
  // the arrows do not move a sitting character
  const [seat] = game.pictures(GIRL_SITTING).map(({ x }) => x);
  game.holdButton('left', WALK_MS);
  expect(
    game.pictures(GIRL_SITTING).map(({ x }) => x),
    `${part}: the place of the sitting character`,
  ).toEqual([seat]);

  tapHand(game, part);
  expectPicture(game, GIRL_SITTING, 0);
  expectStands(game, stood, part);
}

export function expectStands(game: FakeGame, { x, y }: Point, label: string): void {
  expectPicture(game, GIRL);
  const now = game.bodyMiddle();
  expect(Math.hypot(now.x - x, now.y - y), `${label}: from where the character stood`).toBeLessThanOrEqual(TOLERANCE);
}

// the number of things on the screen and their colors
function look(game: FakeGame): string {
  return game
    .shown()
    .map(({ kind, key, colors }) => `${kind} ${key} ${colors.join()}`)
    .sort()
    .join('\n');
}

export function expectWashes(game: FakeGame, part: HandName): void {
  const before = look(game);
  tapHand(game, part);
  game.run(WASHING_MS);
  expect(look(game), `${part}: the screen during the wash`).not.toBe(before);
  game.run(WASHED_MS);
  expect(look(game), `${part}: the screen after the wash`).toBe(before);
  game.run(PHONE_FRAME_MS);
}

// where to tap the source: its hand, which moves off the attack and defense buttons, or else the source itself
export function approachDrawnSource(game: FakeGame, source: Shown): Point {
  for (let step = 0; step < 100; step += 1) {
    const box = boxOf(source);
    const target = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    if (Math.abs(game.bodyMiddle().x - target.x) <= 20) {
      const hand = game.shown().find(({ kind, interactive, name }) => kind === 'circle' && interactive && name === handButtonName('streetApple'));
      return hand === undefined ? target : { x: hand.x, y: hand.y };
    }
    game.holdButton(game.bodyMiddle().x < target.x ? 'right' : 'left', 60, 20);
  }
  return expect.fail(`${game.room}: the moving drawn source must become reachable`);
}
