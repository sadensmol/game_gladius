import { expect } from 'vitest';

import { CLUB_DOOR, CLUB_DOOR_OPEN, GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE, GIRL_SITTING } from '../../assets';
import { type Character, CHARACTER_REGISTRY_KEY } from '../../character';
import { CHARACTER_SETUP_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout, handPlace, type RoomName, TrainingScene } from '../../scenes/training';
import { nativeHud } from '../school98/native-hud';

export const FRAME_MS = 20;

const WINDOW = { width: 1180, height: 820 };
const TOLERANCE = 0.5;
const LONGEST_WALK_MS = 10_000;
// a jump goes far higher than a step of a walk, in window pixels
const JUMP_HEIGHT = 30;
// a held key repeats after this time, and then this often
const REPEAT_DELAY_MS = 500;
const REPEAT_MS = 40;
const FINGER = { id: 1, pointerId: 11 };
const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };

type RoomData = NonNullable<Parameters<TrainingScene['create']>[0]>;
type HandName = Parameters<typeof handPlace>[0];
type Handler = (...args: unknown[]) => void;
type Listener = { readonly event: string; readonly handler: Handler; readonly context: unknown };
type Point = { readonly x: number; readonly y: number };
type Picture = { readonly key: string; readonly url: string };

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

type Shown = {
  readonly kind: 'image' | 'circle' | 'rectangle' | 'other';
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
  readonly listeners: Listener[];
};

// any method these tests do not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// with no other methods: the keys of the game must not need them
class FakeEmitter {
  private listeners: Listener[] = [];

  on(event: string, handler: Handler, context?: unknown): this {
    this.listeners.push({ event, handler, context });
    return this;
  }

  off(event: string, handler?: Handler): this {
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

function gameObject(shown: Shown): object {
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
      setAngle: (angle = 0) => set({ angle }),
      setDepth: (depth = 0) => set({ depth }),
      setVisible: (visible: boolean) => set({ visible }),
      setInteractive: () => set({ interactive: true }),
      setText: (text: string | number) => set({ text: String(text) }),
      setFontSize: (size: string | number) => set({ fontSize: Number.parseFloat(String(size)) }),
      setTexture: (key: string) => set({ key }),
      destroy: () => set({ visible: false, interactive: false }),
      on: (event: string, handler: Handler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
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
  private objects: Shown[] = [];
  private shutdownListeners: Handler[] = [];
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

  constructor(private data: RoomData, age = PLAYER.age) {
    this.player = { ...PLAYER, age };
    this.open();
  }

  private open(): void {
    this.objects = [];
    this.active = true;
    this.lifecycleListeners = new Map();
    const listen = (event: string, handler: Handler): void => {
      if (event === 'shutdown') {
        this.shutdownListeners.push(handler);
      }
      this.lifecycleListeners.set(event, [...(this.lifecycleListeners.get(event) ?? []), handler]);
    };
    Object.assign(this.scene, {
      scale: withFallback({ ...WINDOW }),
      events: withFallback({ on: listen, once: listen }),
      add: withFallback({
        image: (x: number, y: number, key: string) => this.draw('image', { x, y, key }),
        circle: (x = 0, y = 0, radius = 128) => this.draw('circle', { x, y, displayWidth: 2 * radius, displayHeight: 2 * radius }),
        rectangle: (x = 0, y = 0, width = 128, height = 128) => this.draw('rectangle', { x, y, displayWidth: width, displayHeight: height }),
        triangle: (x = 0, y = 0) => this.draw('other', { x, y }),
        graphics: () => this.draw('other', {}),
        text: (x: number, y: number, text: string) => this.draw('other', { x, y, text }),
      }),
      load: withFallback({ svg: (key: string, url: string) => this.urls.set(key, url) }),
      cache: { audio: { exists: () => false } },
      sound: withFallback({}),
      input: { keyboard: this.keyboard },
      game: { events: this.gameEvents },
      scene: withFallback({
        start: (key: string) => {
          this.startedScreen = key;
        },
        sleep: () => {
          this.active = false;
          for (const handler of this.lifecycleListeners.get('sleep') ?? []) handler();
        },
        launch: (key: string) => { this.startedScreen = key; },
        restart: (next?: RoomData) => {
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

  private draw(kind: Shown['kind'], own: Partial<Shown>): object {
    const shown: Shown = {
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
    return gameObject(shown);
  }

  get room(): RoomName | undefined {
    return this.data.room;
  }

  run(ms: number): void {
    for (let passed = 0; passed < ms; passed += FRAME_MS) {
      this.passedMs += FRAME_MS;
      if (this.active) this.scene.update(this.passedMs, FRAME_MS);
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
    for (let passed = 0; passed < ms; passed += FRAME_MS) {
      this.run(FRAME_MS);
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

  private shown(): readonly Shown[] {
    return this.objects.filter(({ visible }) => visible).sort((a, b) => a.depth - b.depth);
  }

  isPictureShown({ url }: Picture): boolean {
    return this.shown().some(({ kind, key }) => kind === 'image' && this.urls.get(key) === url);
  }

  isTextShown(words: string): boolean {
    return this.shown().some(({ text }) => text === words);
  }

  isHandShown(part: HandName): boolean {
    const { x, y } = this.hand(part);
    return this.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
  }

  hand(part: HandName): Point {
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

  private body(): Shown {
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
  private fire({ x, y }: Point, events: readonly string[]): void {
    const target = this.shown()
      .filter((shown) => shown.interactive && covers(shown, { x, y }))
      .at(-1);
    for (const { handler, context } of target?.listeners.filter(({ event }) => events.includes(event)) ?? []) {
      handler.call(context, FINGER, 0, 0, { stopPropagation: () => undefined });
    }
  }

  tap(point: Point): void {
    this.fire(point, ['pointerdown']);
    this.fire(point, ['pointerup', 'pointerout']);
  }

  // on the round buttons, to this place or as far as the character can go
  walkToX(goalX: number): void {
    const name = goalX < this.middleX() ? 'left' : 'right';
    const button = buttonLayout(WINDOW.width, WINDOW.height)[name];
    this.fire(button, ['pointerdown']);
    for (let passed = 0; passed < LONGEST_WALK_MS && this.middleX() < goalX === (name === 'right'); passed += FRAME_MS) {
      this.run(FRAME_MS);
    }
    this.fire(button, ['pointerup', 'pointerout']);
    this.run(FRAME_MS);
  }

  walkTo(part: HandName): void {
    if (this.room === 'club' && part === 'door') {
      const name = this.hand(part).x < this.middleX() ? 'left' : 'right';
      const button = buttonLayout(WINDOW.width, WINDOW.height)[name];
      this.fire(button, ['pointerdown']);
      for (let passed = 0; passed < LONGEST_WALK_MS && !this.isHandShown(part); passed += FRAME_MS) this.run(FRAME_MS);
      this.fire(button, ['pointerup', 'pointerout']);
      this.run(FRAME_MS);
    } else {
      this.walkToX(this.hand(part).x);
    }
    expect(this.isHandShown(part), `${this.room}: the hand of the ${part}`).toBe(true);
  }
}

function covers({ kind, x, y, originX, originY, displayWidth, displayHeight }: Shown, point: Point): boolean {
  if (kind === 'circle') {
    return Math.hypot(point.x - x, point.y - y) <= displayWidth / 2;
  }
  const left = x - originX * displayWidth;
  const top = y - originY * displayHeight;
  return point.x >= left && point.x <= left + displayWidth && point.y >= top && point.y <= top + displayHeight;
}
