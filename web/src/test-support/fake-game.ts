import { expect } from 'vitest';

import { CLUB_DOOR, CLUB_DOOR_OPEN, CLUB_WALLPAPER, GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE } from '../assets';
import { type Character, CHARACTER_REGISTRY_KEY } from '../character';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { GAME_AUDIO_KEY, GameAudio } from '../game-audio';
import { SCENE_GAMEPLAY_KEY, type SceneGameplay } from '../meet/gameplay';
import { MEETING_KEY } from '../meet/meeting';
import { pushUpButtonPlace } from '../scenes/club';
import * as art from '../assets';
import { type Station } from '../metro';
import { isMetroRoom, metroPictures } from '../scenes/metro-rooms';
import { type ButtonName, buttonLayout, CROSSED_HAND_COLOR, handButtonName, handPlace, type RoomName, TrainingScene } from '../scenes/training';

export const ROOM_WIDTH = 800;
export const ROOM_HEIGHT = 600;
export const FLOOR_TOP = 420;
export const TOLERANCE = 0.5;

const DOOR_WIDTH = 150;
const DOOR_HEIGHT = 330;
const DOOR_GAP = 10;
const FRAME_MS = 20;
const LONG_WALK_MS = 40_000;
const WALK_FRAME_MS = 500;
const FINGER = { id: 1, pointerId: 11 };

type RoomData = NonNullable<Parameters<TrainingScene['create']>[0]>;
export type HandName = Parameters<typeof handPlace>[0];
type Handler = (...args: unknown[]) => void;
type Texture = { readonly url: string; readonly width: number; readonly height: number };

export type WindowSize = { readonly width: number; readonly height: number };
export type Point = { readonly x: number; readonly y: number };
export type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
export type Picture = { readonly key: string; readonly url: string };
export type End = 'left' | 'right';

type Drawn = Pick<Shown, 'kind' | 'key' | 'x' | 'y' | 'originX' | 'originY' | 'displayWidth' | 'displayHeight'>;

export function sceneAsset(room: RoomName | undefined, part: string, fallback: Picture): Picture {
  if (room === undefined || !isMetroRoom(room)) return fallback;
  return metroPictures(room, 'varketili').find((picture) => picture.part === part)?.asset ?? expect.fail(`${room}: no ${part} descriptor`);
}

export function expectStreetBackdrop(view: { readonly room: RoomName | undefined; readonly size: WindowSize; readonly pictures: (picture: Picture) => readonly Drawn[] }): void {
  const { room, size, pictures } = view;
  if (room === undefined || !isMetroRoom(room)) return;
  const descriptors = metroPictures(room, 'varketili');
  if (descriptors.find(({ part }) => part === 'wallpaper')?.asset.key !== 'tbilisi-sky') return;
  const frontage = descriptors.find(({ part }) => String(part) === 'frontage');
  if (frontage === undefined) return expect.fail(`${room}: the sky requires its unique frontage`);
  const found = pictures(frontage.asset);
  expect(found, `${room}: one unique frontage`).toHaveLength(1);
  const scale = Math.min(size.width / 800, size.height / 600);
  for (const drawing of found) {
    expect(drawing.displayWidth, `${room}: frontage uses door-relative scale`).toBeCloseTo(3200 * scale, 3);
    expect(drawing.displayHeight, `${room}: frontage keeps source aspect`).toBeCloseTo(330 * scale, 3);
    expect(drawing.y + (1 - drawing.originY) * drawing.displayHeight, `${room}: frontage meets pavement`).toBeCloseTo(size.height * 420 / 600, 3);
    expect('flipX' in drawing && drawing.flipX === true, `${room}: no mirrored unique frontage`).toBe(false);
  }
}

export function portalBox(room: RoomName | undefined, part: HandName, shown: readonly Drawn[], home: Station = 'varketili'): Box | undefined {
  const descriptors = room !== undefined && isMetroRoom(room) ? metroPictures(room, home) : [];
  const descriptor = descriptors.find((picture) => picture.part === part);
  const interior = part === 'toiletDoor' ? art.TOILET_DOOR
    : room === 'toilet' && part === 'leftDoor' ? art.DOOR
    : room === 'club' && part === 'door' ? art.CLUB_DOOR
    : room === 'school98' && part === 'leftDoor' ? art.DOOR
    : room === 'mcdonalds' && part === 'leftDoor' ? art.MCDONALDS_DOOR
    : ['corridor', 'ground'].includes(room ?? '') && part === 'door' ? art.LIFT_DOORS
    : room === 'ground' && part === 'leftDoor' ? art.HOUSE_DOOR
    : ['bedroom', 'hall', 'kitchen', 'corridor'].includes(room ?? '') && ['door', 'leftDoor'].includes(part) ? art.DOOR : undefined;
  const asset = descriptor?.asset ?? interior;
  if (asset === undefined) return undefined;
  const variants = new Map([
    [art.DOOR.key, art.DOOR_OPEN], [art.TOILET_DOOR.key, art.TOILET_DOOR_OPEN],
    [art.CLUB_DOOR.key, art.CLUB_DOOR_OPEN], [art.HOUSE_DOOR.key, art.HOUSE_DOOR_OPEN],
    [art.LIFT_DOORS.key, art.LIFT_DOORS_OPEN], [art.TRAIN_DOORS.key, art.TRAIN_DOORS_OPEN],
    [art.MCDONALDS.key, art.MCDONALDS_OPEN], [art.SCHOOL_BUILDING.key, art.SCHOOL_BUILDING_OPEN],
    [art.MCDONALDS_DOOR.key, art.MCDONALDS_DOOR_OPEN],
  ]);
  const matches = shown.filter((object) => object.kind === 'image' && [asset.key, variants.get(asset.key)?.key].includes(object.key.replace(/^room-/, '')))
    .sort((a, b) => a.x - b.x);
  const duplicate = descriptors.filter((picture) => picture.asset.key === asset.key && ['door', 'leftDoor'].includes(picture.part)).length === 2
    || ['hall', 'kitchen'].includes(room ?? '') && asset.key === art.DOOR.key;
  expect(matches, `${room}: rendered ${part} (${asset.key})`).toHaveLength(duplicate ? 2 : 1);
  const object = matches[duplicate && part === 'door' ? 1 : 0];
  if (object === undefined) return expect.fail(`${room}: missing ${part}`);
  const box = { left: object.x - object.originX * object.displayWidth, top: object.y - object.originY * object.displayHeight,
    width: object.displayWidth, height: object.displayHeight };
  if (part === 'school' || part === 'restaurant') {
    const aperture = part === 'school' ? { x: 158, y: 168, width: 84, height: 112 } : { x: 156, y: 178, width: 88, height: 102 };
    return { left: box.left + aperture.x * box.width / 400, top: box.top + aperture.y * box.height / 280,
      width: aperture.width * box.width / 400, height: aperture.height * box.height / 280 };
  }
  if (/^tbilisi-entrance-/.test(asset.key)) {
    return { left: box.left + box.width * 225 / 600, top: box.top + box.height * 150 / 330,
      width: box.width * 150 / 600, height: box.height * 180 / 330 };
  }
  return box;
}

export function portalCenter(box: Box): Point {
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

export function portalHand(box: Box, shown: readonly (Drawn & { readonly interactive?: boolean })[]): Point | undefined {
  const matches = shown.filter((object) => object.kind === 'circle' && object.interactive &&
    object.x >= box.left - TOLERANCE && object.x <= box.left + box.width + TOLERANCE &&
    Math.abs(object.y - box.top - box.height / 2) <= TOLERANCE &&
    shown.some((drawing) => drawing.kind === 'graphics' && Math.hypot(drawing.x - object.x, drawing.y - object.y) <= TOLERANCE));
  expect(matches.length, 'at most one hand belongs to the requested aperture').toBeLessThanOrEqual(1);
  const hand = matches[0];
  return hand === undefined ? undefined : { x: hand.x, y: hand.y };
}

type PortalFrame = {
  readonly room: RoomName | undefined;
  readonly end: End;
  readonly picture: Picture;
  readonly shown: readonly Drawn[];
};

export function expectPortalFrame(box: Box, size: WindowSize, { room, end, picture, shown }: PortalFrame): void {
  const scale = Math.min(size.width / 800, size.height / 600);
  const descriptors = room !== undefined && isMetroRoom(room) ? metroPictures(room, 'varketili') : [];
  const worldStreet = descriptors.find(({ part }) => part === 'wallpaper')?.asset.key === 'tbilisi-sky';
  const facade = /^tbilisi-entrance-/.test(picture.key);
  let left = end === 'left' ? 10 * scale : size.width - 160 * scale;
  if (room === 'club' && end === 'right') {
    const wall = shown.find((drawing) => drawing.kind === 'image' && drawing.key.replace(/^room-/, '') === CLUB_WALLPAPER.key);
    expect(wall, 'the club exit has an independent training-wall anchor').toBeDefined();
    if (wall === undefined) return expect.fail('the training wall must render');
    if (Math.abs(wall.x - (size.width - 800 * scale) / 2) > TOLERANCE) left = wall.x + 2240 * scale;
  } else if (worldStreet) {
    expect(['street', 'universityStreet', 'clubStreet'], 'the supported independent street-placement contract').toContain(room);
    const frontage = descriptors.find(({ part }) => String(part) === 'frontage');
    if (frontage === undefined) return expect.fail('the world origin needs its distinct frontage');
    const anchors = shown.filter((drawing) => drawing.kind === 'image' && drawing.key.replace(/^room-/, '') === frontage.asset.key);
    expect(anchors, 'one independent world-origin frontage').toHaveLength(1);
    const anchor = anchors[0];
    if (anchor === undefined) return expect.fail('the world-origin frontage must render');
    expect(Math.abs(anchor.displayWidth - 3200 * scale), 'independent frontage source width').toBeLessThanOrEqual(TOLERANCE);
    expect(Math.abs(anchor.displayHeight - 330 * scale), 'independent frontage source height').toBeLessThanOrEqual(TOLERANCE);
    expect(Math.abs(anchor.y + (1 - anchor.originY) * anchor.displayHeight - size.height * 420 / 600), 'independent frontage floor line').toBeLessThanOrEqual(TOLERANCE);
    expect('flipX' in anchor && anchor.flipX === true, 'the unique world-origin frontage is not mirrored').toBe(false);
    const worldLeft = room === 'street' ? (end === 'left' ? 325 : 900)
      : room === 'clubStreet' ? (end === 'left' ? 325 : 2725) : (end === 'left' ? 900 : 2725);
    left = anchor.x - anchor.originX * anchor.displayWidth + worldLeft * scale;
  } else expect(facade, 'a world facade must not use a stationary viewport oracle').toBe(false);
  expect(Math.abs(box.left - left), 'the door drawing keeps its independent horizontal placement').toBeLessThanOrEqual(TOLERANCE);
  expect(Math.abs(box.width - (facade ? 600 : 150) * scale), 'the door drawing keeps its independent source width').toBeLessThanOrEqual(TOLERANCE);
  expect(Math.abs(box.height - 330 * scale), 'the door drawing keeps its independent source height').toBeLessThanOrEqual(TOLERANCE);
  expect(Math.abs(box.top - (size.height * 420 / 600 - 330 * scale)), 'the door drawing stands on the pavement or floor').toBeLessThanOrEqual(TOLERANCE);
}

export type Approach = {
  readonly point: () => Point;
  readonly personX: () => number;
  readonly near: () => boolean;
  readonly hold: (direction: End, ms: number) => void;
  readonly window: () => WindowSize;
};

export function approachRendered(target: Approach): number {
  let elapsed = 0;
  for (; elapsed < 40_000 && !target.near(); elapsed += 20) {
    target.hold(target.point().x < target.personX() ? 'left' : 'right', 20);
  }
  expect(target.near(), 'the requested rendered hand becomes reachable').toBe(true);
  return elapsed;
}

export function retreatRendered(target: Approach): void {
  approachRendered(target);
  const direction = target.personX() < target.point().x ? 'left' : 'right';
  for (let frame = 0; frame < 500 && target.near(); frame += 1) target.hold(direction, 20);
  expect(target.near(), 'the requested hand disappears outside reach').toBe(false);
  const point = target.point();
  expect(point.x > 0 && point.x < target.window().width && point.y > 0 && point.y < target.window().height, 'the distant aperture stays visible').toBe(true);
}

export type Shown = {
  readonly kind: 'image' | 'circle' | 'rectangle' | 'triangle' | 'graphics' | 'text';
  key: string;
  // the name that the scene gives, if any
  name?: string;
  text: string;
  fontSize: number;
  x: number;
  y: number;
  originX: number;
  originY: number;
  displayWidth: number;
  displayHeight: number;
  // in degrees, clockwise
  angle: number;
  alpha: number;
  depth: number;
  visible: boolean;
  interactive: boolean;
  flipX?: boolean;
  hitTest?: (point: Point) => boolean;
  colors: number[];
  readonly listeners: { readonly event: string; readonly handler: Handler; readonly context: unknown }[];
};

export const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
export const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
export const EVERY_WINDOW: readonly WindowSize[] = [
  IPAD_LANDSCAPE,
  IPAD_PORTRAIT,
  { width: 3840, height: 480 },
  { width: 320, height: 2160 },
];

const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };

// any method these tests do not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// about the size of the words: a fake screen has no font
function wordsSize(text: string, fontSize: number): Pick<Shown, 'text' | 'fontSize' | 'displayWidth' | 'displayHeight'> {
  return { text, fontSize, displayWidth: 0.6 * fontSize * text.length, displayHeight: 1.2 * fontSize };
}

// as in Phaser, a scale multiplies the own size of an object, and a new texture keeps the scale
function gameObject(shown: Shown, textures: ReadonlyMap<string, Texture>): object {
  const { displayWidth: ownWidth, displayHeight: ownHeight } = shown;
  const set = (changes: Partial<Shown>): object => Object.assign(shown, changes) && self;
  const paint = (color: number): object => {
    shown.colors.push(color);
    return self;
  };
  Object.defineProperty(shown, 'width', { get: () => shown.displayWidth });
  Object.defineProperty(shown, 'height', { get: () => shown.displayHeight });
  const self: object = withFallback(
    Object.assign(shown, {
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setPosition: (x = 0, y = x) => set({ x, y }),
      setX: (x: number) => set({ x }),
      setY: (y: number) => set({ y }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setScale: (x: number, y = x) => set({ displayWidth: x * ownWidth, displayHeight: y * ownHeight }),
      setAngle: (angle = 0) => set({ angle }),
      setRotation: (radians = 0) => set({ angle: (radians * 180) / Math.PI }),
      setAlpha: (alpha = 1) => set({ alpha }),
      setName: (name: string) => set({ name }),
      setDepth: (depth = 0) => set({ depth }),
      setVisible: (visible: boolean) => set({ visible }),
      setFlipX: (flipX: boolean) => set({ flipX }),
      setInteractive: (area?: object, hit?: (area: object, x: number, y: number) => boolean) => set({ interactive: true,
        ...(area !== undefined && hit !== undefined ? { hitTest: (point: Point) => {
          const box = boxOf(shown);
          return hit(area, (point.x - box.left) * ownWidth / box.width, (point.y - box.top) * ownHeight / box.height);
        } } : {}) }),
      disableInteractive: () => set({ interactive: false }),
      setText: (text: string | number) => set(wordsSize(String(text), shown.fontSize)),
      setFontSize: (size: string | number) => set(wordsSize(shown.text, Number.parseFloat(String(size)))),
      setTexture: (key: string) => {
        const { width = 1, height = 1 } = textures.get(shown.key) ?? {};
        const next = textures.get(key) ?? { width: 1, height: 1 };
        return set({ key, displayWidth: (shown.displayWidth * next.width) / width, displayHeight: (shown.displayHeight * next.height) / height });
      },
      clear: () => set({ colors: [] }),
      fillStyle: paint,
      lineStyle: (_width: number, color: number) => paint(color),
      destroy: () => set({ visible: false, interactive: false }),
      on: (event: string, handler: Handler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
    }),
  );
  return self;
}

export function boxOf({ x, y, originX, originY, displayWidth, displayHeight }: Shown): Box {
  return { left: x - originX * displayWidth, top: y - originY * displayHeight, width: displayWidth, height: displayHeight };
}

function covers(shown: Shown, { x, y }: Point): boolean {
  if (shown.hitTest !== undefined) return shown.hitTest({ x, y });
  if (shown.kind === 'circle') {
    return Math.hypot(x - shown.x, y - shown.y) <= shown.displayWidth / 2;
  }
  const { left, top, width, height } = boxOf(shown);
  return x >= left && x <= left + width && y >= top && y <= top + height;
}

type Opening = {
  readonly clock?: GameClock;
  readonly gameplay?: SceneGameplay;
  readonly size?: WindowSize;
  readonly player?: Partial<Character>;
  // false: every download of a sound failed
  readonly hasSounds?: boolean;
};

// the training screen as Phaser runs it: a restart takes effect after the frame. The clock stands still: a test moves it
export class FakeGame {
  // the rooms opened after the first one
  readonly opened: (RoomName | undefined)[] = [];
  // Loop playback must not count as trainer speech or knocking.
  readonly sounds: string[] = [];
  private readonly scene = new TrainingScene();
  private readonly textures = new Map<string, Texture>();
  private readonly loadedSounds = new Set<string>();
  private readonly scale: { width: number; height: number };
  private objects: Shown[] = [];
  private resizeListeners: Handler[] = [];
  private shutdownListeners: Handler[] = [];
  private timers: { atMs: number; readonly call: () => void }[] = [];
  private passedMs = 0;
  private restarting = false;
  private audio: GameAudio | undefined;

  constructor(
    private data: RoomData,
    private readonly opening: Opening = {},
  ) {
    this.scale = withFallback({
      ...(opening.size ?? IPAD_LANDSCAPE),
      on: (event: string, handler: Handler) => event === 'resize' && this.resizeListeners.push(handler),
      off: (_event: string, handler: Handler) => {
        this.resizeListeners = this.resizeListeners.filter((listener) => listener !== handler);
      },
    });
    this.open();
  }

  private open(): void {
    this.objects = [];
    this.timers = [];
    const registry = new Map<string, unknown>([
      [CHARACTER_REGISTRY_KEY, { ...PLAYER, ...this.opening.player }],
      [GAME_CLOCK_KEY, this.opening.clock],
      [SCENE_GAMEPLAY_KEY, this.opening.gameplay],
      [MEETING_KEY, this.opening.gameplay?.kind === 'managed' ? this.opening.gameplay.session : undefined],
    ]);
    const listen = (event: string, handler: Handler): void => {
      if (event === 'shutdown') {
        this.shutdownListeners.push(handler);
      }
    };
    // Phaser throws on a sound that is not in its cache
    const play = (key: string): boolean => {
      if (!this.loadedSounds.has(key)) {
        throw new Error(`there is no audio asset with key "${key}" in the cache`);
      }
      this.sounds.push(key);
      return true;
    };
    const after = (delay: number, call: () => void): object => {
      const timer = { atMs: this.passedMs + delay, call };
      this.timers.push(timer);
      return withFallback({
        remove: () => {
          this.timers = this.timers.filter((other) => other !== timer);
        },
      });
    };
    Object.assign(this.scene, {
      scale: this.scale,
      events: withFallback({ on: listen, once: listen }),
      add: withFallback({
        image: (x: number, y: number, key: string) => {
          const { width = 0, height = 0 } = this.textures.get(key) ?? {};
          return this.draw('image', { x, y, key, displayWidth: width, displayHeight: height });
        },
        circle: (x = 0, y = 0, radius = 128) => this.draw('circle', { x, y, displayWidth: 2 * radius, displayHeight: 2 * radius }),
        rectangle: (x = 0, y = 0, width = 128, height = 128) => this.draw('rectangle', { x, y, displayWidth: width, displayHeight: height }),
        triangle: (x = 0, y = 0) => this.draw('triangle', { x, y }),
        graphics: () => this.draw('graphics', {}),
        text: (x: number, y: number, text: string | number, style?: { readonly fontSize?: string | number }) =>
          this.draw('text', { x, y, originX: 0, originY: 0, ...wordsSize(String(text), Number.parseFloat(String(style?.fontSize ?? 16))) }),
      }),
      load: withFallback({
        // Phaser never loads a key twice
        svg: (key: string, url: string, raster?: { readonly width?: number; readonly height?: number }) =>
          this.textures.set(key, this.textures.get(key) ?? { url, width: raster?.width ?? 0, height: raster?.height ?? 0 }),
        audio: (key: string) => (this.opening.hasSounds ?? true) && this.loadedSounds.add(key),
      }),
      cache: withFallback({ audio: withFallback({ exists: (key: string) => this.loadedSounds.has(key), has: (key: string) => this.loadedSounds.has(key) }) }),
      textures: { exists: (key: string) => this.textures.has(key) },
      sound: withFallback({
        locked: false,
        play,
        add: (key: string, config?: { readonly loop?: boolean }) => {
          if (!this.loadedSounds.has(key)) {
            throw new Error(`there is no audio asset with key "${key}" in the cache`);
          }
          return withFallback({ key, play: () => config?.loop === true ? true : play(key) });
        },
      }),
      time: withFallback({
        delayedCall: after,
        addEvent: ({ delay = 0, callback }: { readonly delay?: number; readonly callback: () => void }) => after(delay, callback),
      }),
      tweens: withFallback({}),
      input: withFallback({}),
      scene: withFallback({
        restart: (next?: RoomData) => {
          this.opened.push(next?.room);
          this.data = next ?? this.data;
          this.restarting = true;
        },
      }),
      registry: { get: (key: string) => registry.get(key), has: (key: string) => registry.get(key) !== undefined },
    });
    this.audio ??= new GameAudio(this.scene);
    registry.set(GAME_AUDIO_KEY, this.audio);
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
      alpha: 1,
      depth: 0,
      visible: true,
      interactive: false,
      colors: [],
      listeners: [],
      ...own,
    };
    this.objects.push(shown);
    return gameObject(shown, this.textures);
  }

  get room(): RoomName | undefined {
    return this.data.room;
  }

  get window(): WindowSize {
    return { width: this.scale.width, height: this.scale.height };
  }

  get elapsedMs(): number { return this.passedMs; }

  // what the player sees, back to front
  shown(): readonly Shown[] {
    return this.objects.filter(({ visible, alpha }) => visible && alpha > 0).sort((a, b) => a.depth - b.depth);
  }

  pictures({ url }: Picture): readonly Shown[] {
    return this.shown().filter(({ kind, key }) => kind === 'image' && url !== '' && this.textures.get(key)?.url === url);
  }

  // a phrase can stand on several lines
  texts(): readonly string[] {
    return this.shown()
      .filter(({ kind }) => kind === 'text')
      .map(({ text }) => text.replace(/\s+/g, ' ').trim())
      .filter((text) => text !== '');
  }

  counters(): readonly string[] {
    return this.texts().filter((text) => /^\d+ \/ \d+$/.test(text));
  }

  run(ms: number, frameMs = FRAME_MS): void {
    for (let passed = 0; passed < ms; passed += frameMs) {
      this.passedMs += frameMs;
      const due = this.timers.filter(({ atMs }) => atMs <= this.passedMs);
      this.timers = this.timers.filter((timer) => !due.includes(timer));
      for (const { call } of due) {
        call();
      }
      this.scene.update(this.passedMs, frameMs);
      if (this.restarting) {
        this.restarting = false;
        const leaving = this.shutdownListeners;
        this.shutdownListeners = [];
        for (const handler of leaving) {
          handler();
        }
        this.open();
      }
    }
  }

  // as in Phaser, only the top object takes a touch, and a hidden one takes none
  private fire(place: Point, events: readonly string[]): void {
    const target = this.shown()
      .filter((shown) => shown.interactive && covers(shown, place))
      .at(-1);
    for (const { handler, context } of target?.listeners.filter(({ event }) => events.includes(event)) ?? []) {
      handler.call(context, FINGER, 0, 0, { stopPropagation: () => undefined });
    }
  }

  tap(place: Point): void {
    this.fire(place, ['pointerdown']);
    this.fire(place, ['pointerup', 'pointerout']);
  }

  hold(place: Point, ms: number, frameMs = FRAME_MS): void {
    this.fire(place, ['pointerdown']);
    this.run(ms, frameMs);
    this.fire(place, ['pointerup', 'pointerout']);
  }

  holdButton(name: ButtonName, ms: number, frameMs = FRAME_MS): void {
    this.hold(buttonLayout(this.scale.width, this.scale.height)[name], ms, frameMs);
  }

  walk(end: End): void {
    this.holdButton(end, LONG_WALK_MS, WALK_FRAME_MS);
  }

  resize(size: WindowSize): void {
    Object.assign(this.scale, size);
    for (const handler of [...this.resizeListeners]) {
      handler({ ...size });
    }
  }

  isHandShown(end: End): boolean {
    const { x, y } = this.hand(end);
    return this.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
  }

  isHandCrossedOut(end: End): boolean {
    const { x, y } = this.hand(end);
    return this.shown().some(
      (shown) => shown.kind === 'graphics' && shown.colors.includes(CROSSED_HAND_COLOR) && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE,
    );
  }

  handAt(part: HandName): Point {
    if (part === 'trainDoor') return handPlace(part, this.scale.width, this.scale.height);
    const box = portalBox(this.room, part, this.shown(), this.opening.player?.homeStop ?? 'varketili');
    if (box !== undefined) return portalHand(box, this.shown()) ?? portalCenter(box);
    // a shown hand can have moved off the attack and defense buttons
    const shown = this.shown().find(({ kind, interactive, name }) => kind === 'circle' && interactive && name === handButtonName(part));
    return shown === undefined ? handPlace(part, this.scale.width, this.scale.height) : { x: shown.x, y: shown.y };
  }

  private hand(end: End): Point {
    return this.handAt(end === 'left' ? 'leftDoor' : 'door');
  }

  approach(end: End): void {
    this.approachPart(end === 'left' ? 'leftDoor' : 'door');
  }

  approachPart(part: HandName): void {
    for (let frame = 0; frame < 2_000; frame += 1) {
      const goal = this.handAt(part);
      if (this.shown().some((object) => object.kind === 'circle' && object.interactive && Math.hypot(object.x - goal.x, object.y - goal.y) <= TOLERANCE)) return;
      this.holdButton(goal.x < this.bodyMiddle().x ? 'left' : 'right', FRAME_MS);
    }
    expect.fail(`${this.room}: ${part} must become reachable`);
  }

  retreat(end: End): void {
    this.approach(end);
    const direction = this.bodyMiddle().x < this.hand(end).x ? 'left' : 'right';
    for (let frame = 0; frame < 500 && this.isHandShown(end); frame += 1) this.holdButton(direction, FRAME_MS);
    expect(this.isHandShown(end), 'the distant hand disappears').toBe(false);
    const point = this.hand(end);
    expect(point.x > 0 && point.x < this.window.width && point.y > 0 && point.y < this.window.height, 'the distant aperture stays on screen').toBe(true);
  }

  // where the hand is and near the bottom of the door, also while no hand shows
  tapDoor(end: End): void {
    const { left, top, width, height } = this.doorAt(end);
    this.tap(this.hand(end));
    this.tap({ x: left + width / 2, y: top + 0.95 * height });
  }

  tapHand(end: End): void {
    this.tap(this.hand(end));
  }

  doorAt(end: End): Box {
    const box = portalBox(this.room, end === 'left' ? 'leftDoor' : 'door', this.shown(), this.opening.player?.homeStop ?? 'varketili');
    if (box === undefined) return expect.fail(`${this.room}: no ${end} door`);
    return box;
  }

  expectDoor(picture: Picture, end: End): void {
    const { width, height } = this.window;
    const scale = Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
    const wall = this.pictures(CLUB_WALLPAPER)[0];
    const worldAnchored = this.room === 'club' && wall !== undefined && Math.abs(wall.x - (width - ROOM_WIDTH * scale) / 2) > TOLERANCE;
    const door = this.room === 'club' && end === 'right'
      ? { left: worldAnchored ? (wall?.x ?? 0) + 2240 * scale : width - (DOOR_GAP + DOOR_WIDTH) * scale,
        top: height * FLOOR_TOP / ROOM_HEIGHT - DOOR_HEIGHT * scale, width: DOOR_WIDTH * scale, height: DOOR_HEIGHT * scale }
      : this.doorAt(end);
    const selected = picture.key === art.METRO_ENTRANCE.key ? sceneAsset(this.room, end === 'left' ? 'leftDoor' : 'door', picture) : picture;
    const there = this.pictures(selected)
      .map(boxOf)
      .filter((box) => box.left <= door.left + TOLERANCE && box.top <= door.top + TOLERANCE &&
        box.left + box.width >= door.left + door.width - TOLERANCE && box.top + box.height >= door.top + door.height - TOLERANCE);
    expect(there, `${this.room}: the picture ${picture.key} at the ${end} end`).toHaveLength(1);
    for (const box of there) expectPortalFrame(box, this.window, { room: this.room, end, picture: selected, shown: this.shown() });
  }

  body(): Shown {
    const body = [GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE].flatMap((picture) => this.pictures(picture))[0];
    if (body === undefined) {
      throw new Error(`no character in the room "${this.room}"`);
    }
    return body;
  }

  // the middle of the character's picture, also of a turned one
  bodyMiddle(): Point {
    const { x, y, originX, originY, displayWidth, displayHeight, angle } = this.body();
    const right = (0.5 - originX) * displayWidth;
    const down = (0.5 - originY) * displayHeight;
    const turn = (angle * Math.PI) / 180;
    return { x: x + right * Math.cos(turn) - down * Math.sin(turn), y: y + right * Math.sin(turn) + down * Math.cos(turn) };
  }

  pushUpButton(): Shown | undefined {
    const { x, y } = pushUpButtonPlace(this.scale.width, this.scale.height);
    return this.shown().find((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
  }

  tapPushUp(): void {
    this.tap(pushUpButtonPlace(this.scale.width, this.scale.height));
  }

  holdPushUp(ms: number): void {
    this.hold(pushUpButtonPlace(this.scale.width, this.scale.height), ms);
  }
}

// of real time
export const MINUTE_MS = 3_000;
export const LEG_MS = 3 * MINUTE_MS;
// the open door leads on within this time
export const DOOR_TIME_MS = 1_000;

const MOVE_FRAME_MS = 20;
const SLOW_FRAME_MS = 250;
const TRAIN_PERIOD_MS = 10 * MINUTE_MS;
// in pixels
const CLOSE_ENOUGH = 20;
const STEP_MS = 60;
const MAX_STEPS = 80;

// the clock and the game run along together
export function pass(game: FakeGame, clock: GameClock, ms: number): void {
  for (let passed = 0; passed < ms; passed += SLOW_FRAME_MS) {
    clock.run(SLOW_FRAME_MS);
    game.run(SLOW_FRAME_MS, SLOW_FRAME_MS);
  }
}

// in one long frame
export function jump(game: FakeGame, clock: GameClock, ms: number): void {
  clock.run(ms);
  game.run(MOVE_FRAME_MS);
}

// this many minutes of the game clock after a full ten
export function clockAtMinute(minute: number): GameClock {
  const clock = new GameClock();
  clock.run(minute * MINUTE_MS);
  return clock;
}

// to the next moment so many minutes after a full ten
export function jumpToMinute(game: FakeGame, clock: GameClock, minute: number): void {
  // a real millisecond is a third of one of the clock
  const now = (3 * clock.totalMs()) % TRAIN_PERIOD_MS;
  jump(game, clock, (minute * MINUTE_MS - now + TRAIN_PERIOD_MS) % TRAIN_PERIOD_MS);
}

// until the thing is behind the middle of the character, or the way ends
export function walkTo(game: FakeGame, part: HandName): void {
  if (['door', 'leftDoor', 'school', 'restaurant'].includes(part)) game.approachPart(part);
  else {
    const goal = game.handAt(part).x;
    for (let step = 0; step < MAX_STEPS && Math.abs(goal - game.bodyMiddle().x) > CLOSE_ENOUGH; step += 1) {
      game.holdButton(goal < game.bodyMiddle().x ? 'left' : 'right', STEP_MS, STEP_MS / 2);
    }
  }
  game.run(MOVE_FRAME_MS);
}

export function isHandAt(game: FakeGame, part: HandName): boolean {
  const { x, y } = game.handAt(part);
  return game.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
}

export function expectHand(game: FakeGame, part: HandName): void {
  expect(isHandAt(game, part), `${game.room}: the hand of "${part}"`).toBe(true);
}

export function tapHand(game: FakeGame, part: HandName): void {
  game.tap(game.handAt(part));
  game.run(MOVE_FRAME_MS);
}

// walks up to a thing and taps its hand
export function use(game: FakeGame, part: HandName): void {
  walkTo(game, part);
  expectHand(game, part);
  tapHand(game, part);
}

// walks to the door at this end and through it
export function goThrough(game: FakeGame, end: End, to: RoomName, settleBeforeTap = true): void {
  const from = game.room;
  const before = game.elapsedMs;
  game.approach(end);
  if (settleBeforeTap) game.run(Math.max(0, 40_000 - (game.elapsedMs - before)), 500);
  expect(game.isHandShown(end), `${from}: the hand at the ${end} end`).toBe(true);
  game.tapHand(end);
  game.run(DOOR_TIME_MS);
  expect(game.room, `behind the ${end} door of ${from}`).toBe(to);
}

// through the doors of a train that stands open
export function goThroughTrainDoors(game: FakeGame, to: RoomName): void {
  const from = game.room;
  use(game, 'trainDoor');
  game.run(DOOR_TIME_MS);
  expect(game.room, `behind the train doors of ${from}`).toBe(to);
}

// far from the door nothing opens it, and at the door several taps open it once
export function expectDoorOnlyInFront(game: FakeGame, end: End, to: RoomName): void {
  const label = `${game.room}, the ${end} end`;
  game.retreat(end);
  expect(game.isHandShown(end), `${label}: the hand far from it`).toBe(false);
  game.tapDoor(end);
  game.run(DOOR_TIME_MS);
  expect(game.opened, `${label}: places opened from afar`).toEqual([]);

  game.approach(end);
  for (let tap = 0; tap < 3; tap += 1) {
    game.tapHand(end);
    game.run(100);
  }
  game.run(DOOR_TIME_MS);
  expect(game.opened, `${label}: places opened in front of it`).toEqual([to]);
}

export function expectPicture(game: FakeGame, picture: Picture, count = 1): readonly Shown[] {
  const found = game.pictures(picture);
  expect(found, `${game.room}: pictures "${picture.key}"`).toHaveLength(count);
  return found;
}

// all the words on the screen
export function words(game: FakeGame): string {
  return game.texts().join('\n');
}
