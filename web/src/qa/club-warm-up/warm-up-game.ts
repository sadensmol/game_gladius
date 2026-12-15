import { expect, vi } from 'vitest';
import EventEmitter from 'eventemitter3';
import type * as Phaser from 'phaser';

import { BOY, BOY_MOVING_FRONT, BOY_MOVING_SIDE, GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE } from '../../assets';
import { CHARACTER_REGISTRY_KEY, type Character } from '../../character';
import { GAME_AUDIO_KEY, GameAudio } from '../../game-audio';
import { GAME_CLOCK_KEY, type GameClock } from '../../game-clock';
import { TEXTS } from '../../texts';
import { CharacterSetupScene } from '../../scenes/character-setup';
import { ClockScene } from '../../scenes/clock';
import { GameSettingsScene } from '../../scenes/game-settings';
import { type ButtonName, buttonLayout, handPlace, type RoomName, TrainingScene } from '../../scenes/training';
import { clockAt } from '../club-entrance/clock-at';
import { FakeGame, type Point, type Shown, type WindowSize } from '../club-entrance/fake-game';
import { nativeHud } from '../school98/native-hud';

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
