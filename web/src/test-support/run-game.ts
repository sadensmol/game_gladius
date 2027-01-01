import { expect, vi } from 'vitest';

import {
  BOY,
  BOY_MOVING_FRONT,
  BOY_MOVING_SIDE,
  BOY_SITTING,
  GIRL,
  GIRL_MOVING_FRONT,
  GIRL_MOVING_SIDE,
  GIRL_SITTING,
} from '../assets';
import { type Character, CHARACTER_REGISTRY_KEY } from '../character';
import { CHARACTER_SETUP_SCENE_KEY, GAME_SETTINGS_SCENE_KEY } from '../scenes/scene-keys';
import { inventoryButtonPlace } from '../scenes/inventory-bar';
import { buttonLayout, type RoomName, TrainingScene } from '../scenes/training';
import { isCombatButton } from './combat-buttons';

export const FRAME_MS = 20;

const DEFAULT_WINDOW = { width: 800, height: 600 };
const DEFAULT_PLAYER: Character = {
  gender: 'girl',
  name: 'Nika',
  age: 30,
  belt: 'white',
  floor: 3,
  kimono: 'white',
  pet: 'none',
};

export type RoomData = NonNullable<Parameters<TrainingScene['create']>[0]>;
export type WindowSize = { readonly width: number; readonly height: number };
export type Point = { readonly x: number; readonly y: number };
export type Rect = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
export type Picture = { readonly key: string; readonly url: string };

export type KeyCode =
  | 'ArrowLeft'
  | 'ArrowRight'
  | 'ArrowUp'
  | 'Space'
  | 'ControlLeft'
  | 'ControlRight'
  | 'AltLeft'
  | 'MetaLeft';

const KEY_NAMES: Readonly<Partial<Record<KeyCode, string>>> = {
  Space: ' ',
  ControlLeft: 'Control',
  ControlRight: 'Control',
  AltLeft: 'Alt',
  MetaLeft: 'Meta',
};

export type KeyOptions = {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
  readonly altKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly shiftKey?: boolean;
};

type Handler = (...args: unknown[]) => void;
type Listener = { readonly event: string; readonly handler: Handler; readonly context: unknown };
type HitCallback = (area: unknown, x: number, y: number) => boolean;

export type Shown = {
  readonly kind: 'image' | 'circle' | 'rectangle' | 'text' | 'other';
  key: string;
  // the name that the scene gives, if any
  name?: string;
  text: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
  displayWidth: number;
  displayHeight: number;
  depth: number;
  visible: boolean;
  interactive: boolean;
  hitArea?: unknown;
  hitCallback?: HitCallback;
  crop?: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly listeners: Listener[];
};

export type SyntheticPointer = {
  readonly id: number;
  readonly pointerId: number;
  readonly wasTouch: boolean;
  wasCanceled: boolean;
  downTime: number;
  upTime: number;
  time: number;
  event: { readonly timeStamp: number };
};

type KeyEvent = {
  readonly type: 'keydown' | 'keyup';
  readonly code: KeyCode;
  readonly key: string;
  readonly repeat: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
  readonly target: { readonly tagName: string; readonly isContentEditable: boolean };
  readonly preventDefault: () => void;
};

function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

class FakeEmitter {
  private listeners: Listener[] = [];

  on(event: string, handler: Handler, context?: unknown): this {
    this.listeners.push({ event, handler, context });
    return this;
  }

  once(event: string, handler: Handler, context?: unknown): this {
    const wrapped: Handler = (...args) => {
      this.off(event, wrapped);
      handler.call(context, ...args);
    };
    return this.on(event, wrapped, context);
  }

  off(event: string, handler?: Handler): this {
    this.listeners = this.listeners.filter(
      (listener) => listener.event !== event || (handler !== undefined && listener.handler !== handler),
    );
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

export function boundsOf(shown: Shown): Rect {
  return {
    left: shown.x - shown.originX * shown.displayWidth,
    top: shown.y - shown.originY * shown.displayHeight,
    width: shown.displayWidth,
    height: shown.displayHeight,
  };
}

function makeObject(shown: Shown): object {
  const { displayWidth: ownWidth, displayHeight: ownHeight } = shown;
  const set = (changes: Partial<Shown>): object => Object.assign(shown, changes) && self;
  Object.defineProperty(shown, 'width', { get: () => shown.displayWidth });
  Object.defineProperty(shown, 'height', { get: () => shown.displayHeight });
  const self: object = withFallback(
    Object.assign(shown, {
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setPosition: (x = 0, y = x) => set({ x, y }),
      setX: (x: number) => set({ x }),
      setY: (y: number) => set({ y }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setSize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setScale: (x: number, y = x) => set({ displayWidth: x * ownWidth, displayHeight: y * ownHeight }),
      setDepth: (depth = 0) => set({ depth }),
      setVisible: (visible: boolean) => set({ visible }),
      setCrop: (x?: number, y?: number, width?: number, height?: number) =>
        set({ crop: x === undefined ? undefined : { x, y: y ?? 0, width: width ?? 0, height: height ?? 0 } }),
      setInteractive: (hitArea?: unknown, hitCallback?: HitCallback) =>
        set({
          interactive: true,
          hitArea: hitCallback === undefined ? undefined : hitArea,
          hitCallback,
        }),
      disableInteractive: () => set({ interactive: false, hitArea: undefined, hitCallback: undefined }),
      setText: (text: string | number) => set({ text: String(text) }),
      setTexture: (key: string) => set({ key }),
      setName: (name: string) => set({ name }),
      destroy: () => set({ visible: false, interactive: false }),
      on: (event: string, handler: Handler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
    }),
  );
  return self;
}

export class FakeRunGame {
  readonly opened: (RoomName | undefined)[] = [];
  readonly prevented: KeyCode[] = [];
  lastRestartData: RoomData | undefined;
  window: WindowSize;
  private readonly scene = new TrainingScene();
  private readonly keyboard = new FakeEmitter();
  private readonly inputEvents = new FakeEmitter();
  private readonly gameEvents = new FakeEmitter();
  private readonly scaleEvents = new FakeEmitter();
  private readonly urls = new Map<string, string>();
  private readonly svgSizes = new Map<string, WindowSize>();
  private readonly registryValues = new Map<string, unknown>();
  private objects: Shown[] = [];
  private lifecycle = new FakeEmitter();
  private active = true;
  private passedMs = 0;
  private isRestarting = false;
  private startedScreen: string | undefined;
  private keyQueue: KeyEvent[] = [];
  private lastKeyEvent: KeyEvent | undefined;
  private readonly pointers = new Map<number, SyntheticPointer>();
  private readonly heldModifiers = new Set<'ControlLeft' | 'ControlRight' | 'AltLeft' | 'MetaLeft'>();

  constructor(
    private data: RoomData,
    options: { readonly player?: Partial<Character>; readonly size?: WindowSize } = {},
  ) {
    this.window = { ...(options.size ?? DEFAULT_WINDOW) };
    this.registryValues.set(CHARACTER_REGISTRY_KEY, { ...DEFAULT_PLAYER, ...options.player });
    this.open();
  }

  private open(): void {
    this.objects = [];
    this.active = true;
    this.lifecycle = new FakeEmitter();
    const self = this;
    Object.assign(this.scene, {
      scale: withFallback({
        get width() {
          return self.window.width;
        },
        get height() {
          return self.window.height;
        },
        on: (event: string, handler: Handler, context?: unknown) => self.scaleEvents.on(event, handler, context),
        off: (event: string, handler?: Handler) => self.scaleEvents.off(event, handler),
      }),
      time: {
        get now() {
          return self.passedMs;
        },
      },
      events: withFallback({
        on: (event: string, handler: Handler, context?: unknown) => self.lifecycle.on(event, handler, context),
        once: (event: string, handler: Handler, context?: unknown) => self.lifecycle.once(event, handler, context),
        off: (event: string, handler?: Handler) => self.lifecycle.off(event, handler),
      }),
      add: withFallback({
        image: (x: number, y: number, key: string) => this.draw('image', { x, y, key }),
        circle: (x = 0, y = 0, radius = 128) => this.draw('circle', { x, y, displayWidth: 2 * radius, displayHeight: 2 * radius }),
        rectangle: (x = 0, y = 0, width = 128, height = 128) => this.draw('rectangle', { x, y, displayWidth: width, displayHeight: height }),
        triangle: (x = 0, y = 0) => this.draw('other', { x, y }),
        graphics: () => this.draw('other', {}),
        text: (x: number, y: number, text: string) => this.draw('text', { x, y, text, displayWidth: Math.max(40, text.length * 10), displayHeight: 28 }),
      }),
      load: withFallback({
        svg: (key: string, url: string, size?: WindowSize) => {
          this.urls.set(key, url);
          if (size !== undefined) this.svgSizes.set(key, size);
        },
      }),
      cache: { audio: { exists: () => false } },
      sound: withFallback({}),
      input: withFallback(Object.assign(this.inputEvents, { keyboard: this.keyboard })),
      game: { events: this.gameEvents },
      scene: withFallback({
        get: () => undefined,
        add: () => undefined,
        start: (key: string) => {
          this.startedScreen = key;
        },
        sleep: () => {
          this.active = false;
          this.lifecycle.emit('sleep');
        },
        launch: (key: string) => {
          this.startedScreen = key;
        },
        restart: (next?: RoomData) => {
          this.opened.push(next?.room);
          this.lastRestartData = next;
          this.data = next ?? this.data;
          this.isRestarting = true;
        },
      }),
      registry: {
        get: (key: string) => this.registryValues.get(key),
        set: (key: string, value: unknown) => this.registryValues.set(key, value),
      },
    });
    this.scene.init(this.data);
    this.scene.preload();
    this.scene.create(this.data);
  }

  private draw(kind: Shown['kind'], own: Partial<Shown>): object {
    const shown: Shown = {
      kind,
      key: '',
      text: '',
      x: 0,
      y: 0,
      originX: 0.5,
      originY: 0.5,
      displayWidth: 1,
      displayHeight: 1,
      depth: 0,
      visible: true,
      interactive: false,
      listeners: [],
      ...own,
    };
    this.objects.push(shown);
    return makeObject(shown);
  }

  get room(): RoomName | undefined {
    return this.data.room;
  }

  get nowMs(): number {
    return this.passedMs;
  }

  run(ms: number, stepMs = FRAME_MS): void {
    let remaining = ms;
    while (remaining > 0) {
      const step = Math.min(remaining, stepMs);
      remaining -= step;
      this.passedMs += step;
      vi.advanceTimersByTime(step);
      if (this.active) this.scene.update(this.passedMs, step);
      this.keyQueue = [];
      if (this.isRestarting) {
        this.isRestarting = false;
        this.shutDown();
        this.open();
      }
    }
  }

  private shutDown(): void {
    this.lifecycle.emit('shutdown');
    this.lifecycle.emit('destroy');
    this.keyboard.removeAllListeners();
    this.inputEvents.removeAllListeners();
    this.scaleEvents.removeAllListeners();
  }

  resize(size: WindowSize): void {
    this.window = { ...size };
    this.scaleEvents.emit('resize', { width: size.width, height: size.height });
  }

  loseFocus(): void {
    this.gameEvents.emit('blur');
  }

  visitSettings(kind: 'character' | 'game', during?: () => void): void {
    const button = buttonLayout(this.window.width, this.window.height)[kind === 'character' ? 'settings' : 'gameSettings'];
    this.tapPoint(button);
    expect(this.startedScreen, `${kind} settings scene launched`).toBe(
      kind === 'character' ? CHARACTER_SETUP_SCENE_KEY : GAME_SETTINGS_SCENE_KEY,
    );
    this.keyQueue = [];
    during?.();
    this.keyQueue = [];
    this.active = true;
    this.lifecycle.emit('wake');
  }

  keyDown(code: KeyCode, options: KeyOptions = {}): void {
    if (code === 'ControlLeft' || code === 'ControlRight' || code === 'AltLeft' || code === 'MetaLeft') {
      this.heldModifiers.add(code);
    }
    this.emitKey('keydown', code, options, false);
  }

  repeatKey(code: KeyCode, options: KeyOptions = {}): void {
    this.emitKey('keydown', code, options, true);
  }

  keyUp(code: KeyCode, options: KeyOptions = {}): void {
    if (code === 'ControlLeft' || code === 'ControlRight' || code === 'AltLeft' || code === 'MetaLeft') {
      this.heldModifiers.delete(code);
    }
    this.emitKey('keyup', code, options, false);
  }

  tapKey(code: KeyCode, options: KeyOptions = {}): void {
    this.keyDown(code, options);
    this.keyUp(code, options);
  }

  private emitKey(type: 'keydown' | 'keyup', code: KeyCode, options: KeyOptions, repeat: boolean): void {
    const ctrlHeld = this.heldModifiers.has('ControlLeft') || this.heldModifiers.has('ControlRight');
    const altHeld = this.heldModifiers.has('AltLeft');
    const metaHeld = this.heldModifiers.has('MetaLeft');
    const keyEvent: KeyEvent = {
      type,
      code,
      key: KEY_NAMES[code] ?? code,
      repeat,
      altKey: options.altKey ?? altHeld,
      ctrlKey: options.ctrlKey ?? ctrlHeld,
      metaKey: options.metaKey ?? metaHeld,
      shiftKey: options.shiftKey ?? false,
      target: {
        tagName: options.tagName ?? 'BODY',
        isContentEditable: options.isContentEditable ?? false,
      },
      preventDefault: () => this.prevented.push(code),
    };
    this.keyQueue.push(keyEvent);
    for (const queued of [...this.keyQueue]) {
      if (queued !== this.lastKeyEvent) {
        this.lastKeyEvent = queued;
        this.keyboard.emit(queued.type, queued);
      }
    }
  }

  private pointerFor(pointerId: number, down: boolean, canceled = false): SyntheticPointer {
    const existing = this.pointers.get(pointerId);
    if (existing !== undefined) {
      existing.wasCanceled = canceled;
      existing.time = this.passedMs;
      existing.event = { timeStamp: this.passedMs };
      if (down) existing.downTime = this.passedMs;
      else existing.upTime = this.passedMs;
      return existing;
    }
    const created: SyntheticPointer = {
      id: pointerId,
      pointerId,
      wasTouch: true,
      wasCanceled: canceled,
      downTime: this.passedMs,
      upTime: down ? 0 : this.passedMs,
      time: this.passedMs,
      event: { timeStamp: this.passedMs },
    };
    this.pointers.set(pointerId, created);
    return created;
  }

  private covers(shown: Shown, point: Point): boolean {
    if (shown.kind === 'circle') {
      return Math.hypot(point.x - shown.x, point.y - shown.y) <= shown.displayWidth / 2;
    }
    const box = boundsOf(shown);
    if (point.x < box.left || point.x > box.left + box.width || point.y < box.top || point.y > box.top + box.height) {
      return false;
    }
    if (shown.hitCallback !== undefined) {
      const texture = this.svgSizes.get(shown.key);
      const localX = texture === undefined || box.width === 0 ? point.x - box.left : ((point.x - box.left) / box.width) * texture.width;
      const localY = texture === undefined || box.height === 0 ? point.y - box.top : ((point.y - box.top) / box.height) * texture.height;
      return shown.hitCallback(shown.hitArea, localX, localY);
    }
    return true;
  }

  private targetAt(point: Point): Shown | undefined {
    return this.shown()
      .filter((shown) => shown.interactive && this.covers(shown, point))
      .at(-1);
  }

  private dispatchOn(target: Shown | undefined, event: string, pointer: SyntheticPointer): void {
    const eventData = { stopPropagation: () => undefined };
    for (const { handler, context } of target?.listeners.filter((listener) => listener.event === event) ?? []) {
      handler.call(context, pointer, 0, 0, eventData);
    }
  }

  buttonCenter(name: 'left' | 'right' | 'up' | 'settings' | 'gameSettings'): Point {
    const place = buttonLayout(this.window.width, this.window.height)[name];
    return { x: place.x, y: place.y };
  }

  buttonDown(name: 'left' | 'right' | 'up', pointerId = 1): void {
    const point = this.buttonCenter(name);
    const pointer = this.pointerFor(pointerId, true);
    this.dispatchOn(this.targetAt(point), 'pointerdown', pointer);
    this.inputEvents.emit('pointerdown', pointer);
  }

  buttonUp(name: 'left' | 'right' | 'up', pointerId = 1): void {
    const point = this.buttonCenter(name);
    const pointer = this.pointerFor(pointerId, false);
    const target = this.targetAt(point);
    this.dispatchOn(target, 'pointerup', pointer);
    this.inputEvents.emit('pointerup', pointer);
    this.dispatchOn(target, 'pointerout', pointer);
  }

  buttonUpOutside(pointerId = 1): void {
    const pointer = this.pointerFor(pointerId, false);
    this.inputEvents.emit('pointerupoutside', pointer);
  }

  buttonOut(name: 'left' | 'right' | 'up', pointerId = 1): void {
    const point = this.buttonCenter(name);
    const pointer = this.pointerFor(pointerId, false);
    this.dispatchOn(this.targetAt(point), 'pointerout', pointer);
  }

  buttonCancel(name: 'left' | 'right' | 'up', pointerId = 1): void {
    const point = this.buttonCenter(name);
    const pointer = this.pointerFor(pointerId, false, true);
    const target = this.targetAt(point);
    this.dispatchOn(target, 'pointerup', pointer);
    this.inputEvents.emit('pointerup', pointer);
    this.dispatchOn(target, 'pointerout', pointer);
  }

  tapPoint(point: Point, pointerId = 1): void {
    const down = this.pointerFor(pointerId, true);
    const target = this.targetAt(point);
    this.dispatchOn(target, 'pointerdown', down);
    this.inputEvents.emit('pointerdown', down);
    const up = this.pointerFor(pointerId, false);
    this.dispatchOn(target, 'pointerup', up);
    this.dispatchOn(target, 'pointerout', up);
    this.inputEvents.emit('pointerup', up);
  }

  shown(): readonly Shown[] {
    return this.objects.filter(({ visible }) => visible).sort((a, b) => a.depth - b.depth);
  }

  pictures(asset: Picture): readonly Shown[] {
    return this.shown().filter(({ kind, key }) => kind === 'image' && (key === asset.key || this.urls.get(key) === asset.url));
  }

  texts(): readonly Shown[] {
    return this.shown().filter(({ kind, text }) => kind === 'text' && text.length > 0);
  }

  interactiveHands(): readonly Shown[] {
    const inventoryButton = inventoryButtonPlace(this.window.width, this.window.height);
    const controls = [...Object.values(buttonLayout(this.window.width, this.window.height)), ...(inventoryButton === undefined ? [] : [inventoryButton])];
    return this.shown().filter(
      (shown) =>
        shown.kind === 'circle' &&
        shown.interactive &&
        !isCombatButton(shown) &&
        controls.every((control) => Math.hypot(shown.x - control.x, shown.y - control.y) > 2),
    );
  }

  body(): Shown {
    const urls = [
      GIRL,
      GIRL_MOVING_FRONT,
      GIRL_MOVING_SIDE,
      GIRL_SITTING,
      BOY,
      BOY_MOVING_FRONT,
      BOY_MOVING_SIDE,
      BOY_SITTING,
    ].map(({ url }) => url);
    const found = this.objects.find(({ visible, kind, key }) => visible && kind === 'image' && urls.includes(this.urls.get(key) ?? ''));
    return found ?? expect.fail(`no visible character in room "${this.room}"`);
  }

  bodyMiddleX(): number {
    const { x, displayWidth } = this.body();
    return x + displayWidth / 2;
  }

  bodyY(): number {
    return this.body().y;
  }
}

export function stubEnglishStorage(): Map<string, string> {
  const store = new Map<string, string>([['gladius.language', 'en']]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  });
  return store;
}
