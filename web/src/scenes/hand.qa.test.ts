import { describe, expect, it, vi } from 'vitest';

import { CLUB_DOOR, DOOR, DOOR_OPEN, GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE, PET_CAT_SITTING, PET_DOG_SITTING, PET_RABBIT } from '../assets';
import { type Character, CHARACTER_REGISTRY_KEY } from '../character';
import { portalBox, portalCenter, portalHand } from '../qa/club-entrance/fake-game';
import { type ButtonName, buttonLayout, type ButtonPlace, CROSSED_HAND_COLOR, handPlace, type RoomName, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
// in pixels
const HAND_WIDTH = 60;
// from the middle of the character to the middle of the hand, in the 800x600 room
const HAND_REACH = 75;
const HALF = 0.5;
const TOLERANCE = 0.5;

const FINGER = { id: 1, pointerId: 11 };

const FRAME_MS = 16;
const STEP_MS = 50;
// longer than the walk of a grandmother, who barely walks, through the widest window
const LONG_WALK_MS = 300_000;
const LONG_FRAME_MS = 100_000;
// longer than a door takes to open
const DOOR_TIME_MS = 1_000;

const CHILD_AGE = 3;
const ADULT_AGE = 30;

type RoomData = NonNullable<Parameters<TrainingScene['create']>[0]>;
type HandPart = Parameters<typeof handPlace>[0];
type WindowSize = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };
type Way = Exclude<ButtonName, 'up'>;
type Handler = (...args: unknown[]) => void;

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const DESKTOP: WindowSize = { width: 1920, height: 1080 };
const HUGE: WindowSize = { width: 3840, height: 2160 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };
const VERY_TALL: WindowSize = { width: 320, height: 2160 };
const SMALL: WindowSize = { width: 400, height: 300 };
const WIDE: WindowSize = { width: 2400, height: 800 };
const EVERY_WINDOW = [IPAD_LANDSCAPE, IPAD_PORTRAIT, DESKTOP, VERY_WIDE, VERY_TALL, SMALL, WIDE];

// every room with a hand
const HANDS: Readonly<Partial<Record<RoomName, readonly HandPart[]>>> = {
  bedroom: ['door', 'toiletDoor', 'bed', 'bedsideTable'],
  hall: ['leftDoor', 'door', 'sofa', 'pet'],
  kitchen: ['leftDoor', 'door', 'wallCabinet', 'baseCabinet', 'plate', 'mug'],
  toilet: ['leftDoor', 'wardrobe', 'kimono'],
  corridor: ['leftDoor', 'door'],
  ground: ['leftDoor', 'door'],
  street: ['leftDoor', 'door'],
  varketili: ['leftDoor', 'trainDoor'],
  firstTrain: ['trainDoor'],
  stationSquare: ['door'],
  passage: ['leftDoor', 'door'],
  stationSquare2: ['leftDoor', 'trainDoor'],
  secondTrain: ['trainDoor'],
  technicalUniversity: ['door'],
  universityStreet: ['leftDoor', 'door'],
  clubStreet: ['leftDoor', 'door'],
};
const ROOMS = Object.keys(HANDS) as RoomName[];
// their hands show only in open furniture
const STORED_PARTS: readonly HandPart[] = ['plate', 'mug', 'kimono'];
const PET_INITIAL_KEYS: ReadonlySet<string> = new Set([PET_CAT_SITTING.key, PET_DOG_SITTING.key, PET_RABBIT.key, `room-${PET_RABBIT.key}`]);

class Thing {
  x = 0;
  y = 0;
  originX = 0.5;
  originY = 0.5;
  depth = 0;
  alpha = 1;
  visible = true;
  interactive = false;
  hitTest: ((point: Point) => boolean) | undefined;
  // of the fill and of the border of a round button
  fillAlpha: number | undefined;
  borderAlpha: number | undefined;
  // of the colors of a drawing
  readonly colorAlphas: number[] = [];
  readonly colors: number[] = [];
  readonly handlers: { readonly event: string; readonly handler: Handler }[] = [];

  constructor(
    readonly kind: 'image' | 'circle' | 'triangle' | 'graphics',
    public width: number,
    public height: number,
    public key = '',
  ) {}

  covers({ x, y }: Point): boolean {
    if (this.hitTest !== undefined) return this.hitTest({ x, y });
    if (this.kind === 'circle') {
      return Math.hypot(x - this.x, y - this.y) <= this.width / 2;
    }
    const left = this.x - this.originX * this.width;
    const top = this.y - this.originY * this.height;
    return x >= left && x <= left + this.width && y >= top && y <= top + this.height;
  }

  // how much the fill, the border and each color hide of what is behind them
  opacities(): readonly number[] {
    return [this.fillAlpha, this.borderAlpha, ...this.colorAlphas].filter((alpha) => alpha !== undefined).map((alpha) => alpha * this.alpha);
  }
}

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function phaserObject(thing: Thing, remove: () => void): object {
  const nativeWidth = thing.width;
  const nativeHeight = thing.height;
  const set = (changes: Partial<Thing>): object => Object.assign(thing, changes) && self;
  const paint = (color: number, alpha = 1): object => {
    thing.colors.push(color);
    thing.colorAlphas.push(alpha);
    return self;
  };
  const self: object = withFallback({
    setPosition: (x = 0, y = x) => set({ x, y }),
    setX: (x: number) => set({ x }),
    setY: (y: number) => set({ y }),
    setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
    setDisplaySize: (width: number, height: number) => set({ width, height }),
    setDepth: (depth = 0) => set({ depth }),
    setAlpha: (alpha = 1) => set({ alpha }),
    setVisible: (visible: boolean) => set({ visible }),
    setInteractive: (area?: object, hit?: (area: object, x: number, y: number) => boolean) => set({ interactive: true,
      ...(area !== undefined && hit !== undefined ? { hitTest: (point: Point) => hit(area,
        (point.x - thing.x + thing.originX * thing.width) * nativeWidth / thing.width,
        (point.y - thing.y + thing.originY * thing.height) * nativeHeight / thing.height) } : {}) }),
    disableInteractive: () => set({ interactive: false }),
    setTexture: (key: string) => set({ key }),
    fillStyle: paint,
    lineStyle: (_width: number, color: number, alpha?: number) => paint(color, alpha),
    setFillStyle: (_color: number, fillAlpha = 1) => set({ fillAlpha }),
    setStrokeStyle: (_width: number, _color: number, borderAlpha = 1) => set({ borderAlpha }),
    on: (event: string, handler: Handler) => thing.handlers.push({ event, handler }) && self,
    destroy: remove,
  });
  return self;
}

type OpenData = { readonly data?: RoomData; readonly size?: WindowSize; readonly age?: number };

// the training screen as Phaser runs it
class Game {
  // the rooms that a door opened
  readonly opened: (RoomName | undefined)[] = [];
  things: Thing[] = [];
  private readonly scene = new TrainingScene();
  private readonly resizeHandlers: Handler[] = [];
  private readonly scale: { width: number; height: number };
  private readonly room: RoomName;
  private pet: Thing | undefined;
  private readonly hands = new Map<HandPart, { readonly circle: Thing; readonly drawing: Thing }>();

  constructor({ data = {}, size = IPAD_LANDSCAPE, age = ADULT_AGE }: OpenData) {
    this.room = data.room ?? 'bedroom';
    const textures = new Map<string, { readonly width: number; readonly height: number }>();
    const character: Character = { gender: 'girl', name: 'Nika', age, belt: 'white', floor: 2, kimono: 'blue', pet: 'cat', petName: 'Мурка' };
    this.scale = withFallback({
      ...size,
      on: (event: string, handler: Handler) => event === 'resize' && this.resizeHandlers.push(handler),
    });
    Object.assign(this.scene, {
      scale: this.scale,
      events: withFallback({}),
      input: withFallback({}),
      load: withFallback({ svg: (key: string, _url: string, size: { readonly width: number; readonly height: number }) => textures.set(key, size) }),
      add: withFallback({
        image: (_x: number, _y: number, key: string) => this.add(new Thing('image', textures.get(key)?.width ?? 0, textures.get(key)?.height ?? 0, key)),
        circle: (_x: number, _y: number, radius: number, _color: number, fillAlpha = 1) =>
          this.add(Object.assign(new Thing('circle', 2 * radius, 2 * radius), { fillAlpha })),
        triangle: () => this.add(new Thing('triangle', 0, 0)),
        graphics: () => this.add(new Thing('graphics', 0, 0)),
      }),
      scene: withFallback({ restart: (next?: RoomData) => this.opened.push(next?.room) }),
      registry: { get: (key: string) => (key === CHARACTER_REGISTRY_KEY ? character : undefined), has: (key: string) => key === CHARACTER_REGISTRY_KEY },
    });
    this.scene.preload();
    this.scene.create(data);
    this.pet = this.room === 'hall' ? this.things.find(({ kind, key }) => kind === 'image' && PET_INITIAL_KEYS.has(key)) : undefined;
    for (const part of HANDS[this.room] ?? []) {
      this.hand(part);
    }
  }

  get window(): WindowSize {
    return { width: this.scale.width, height: this.scale.height };
  }

  get unit(): number {
    return Math.min(this.scale.width / ROOM_WIDTH, this.scale.height / ROOM_HEIGHT);
  }

  private add(thing: Thing): object {
    this.things.push(thing);
    return phaserObject(thing, () => {
      this.things = this.things.filter((other) => other !== thing);
      if (this.pet === thing) {
        this.pet = undefined;
      }
      for (const [part, hand] of this.hands) {
        if (hand.circle === thing || hand.drawing === thing) {
          this.hands.delete(part);
        }
      }
    });
  }

  // as in Phaser, only the top object takes a touch, and a hidden one takes none
  private touched(place: Point): Thing | undefined {
    return this.things
      .filter((thing) => thing.visible && thing.alpha > 0 && thing.interactive && thing.covers(place))
      .sort((a, b) => a.depth - b.depth)
      .at(-1);
  }

  private fire(place: Point, event: string): void {
    for (const { handler } of this.touched(place)?.handlers.filter((own) => own.event === event) ?? []) {
      handler(FINGER);
    }
  }

  tap(place: Point): void {
    this.fire(place, 'pointerdown');
  }

  hold(way: Way, ms: number, frameMs: number): void {
    const button = buttonLayout(this.window.width, this.window.height)[way];
    this.fire(button, 'pointerdown');
    this.run(ms, frameMs);
    this.fire(button, 'pointerup');
  }

  run(ms: number, frameMs = FRAME_MS): void {
    for (let passed = 0; passed < ms; passed += frameMs) {
      this.scene.update(passed, frameMs);
    }
  }

  resize(size: WindowSize): void {
    Object.assign(this.scale, size);
    for (const handler of this.resizeHandlers) {
      handler(size);
    }
  }

  // the middle of the character, from the left edge of the window
  personX(): number {
    const body = this.things.find(({ key }) => [GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE].some((picture) => key === `room-${picture.key}`));
    expect(body, 'the character').toBeDefined();
    return body === undefined ? Number.NaN : body.x + body.width / 2;
  }

  place(part: HandPart): ButtonPlace {
    if (part === 'trainDoor') return handPlace(part, this.window.width, this.window.height);
    if (this.room === 'hall' && part === 'pet' && this.pet !== undefined && this.pet.visible && this.pet.alpha > 0) {
      const left = this.pet.x - this.pet.originX * this.pet.width;
      const top = this.pet.y - this.pet.originY * this.pet.height;
      const base = handPlace(part, this.window.width, this.window.height);
      const captured = this.hands.get('pet')?.circle;
      const y =
        captured !== undefined && captured.y >= top - TOLERANCE && captured.y <= top + this.pet.height + TOLERANCE
          ? captured.y
          : top + this.pet.height / 2;
      return { x: left + this.pet.width / 2, y, radius: base.radius };
    }
    const box = portalBox(this.room, part, this.things.filter(({ kind, visible, alpha }) => kind === 'image' && visible && alpha > 0)
      .map((thing) => ({ ...thing, displayWidth: thing.width, displayHeight: thing.height })));
    return box === undefined ? handPlace(part, this.window.width, this.window.height)
      : { ...(portalHand(box, this.things.map((thing) => ({ ...thing, displayWidth: thing.width, displayHeight: thing.height }))) ?? portalCenter(box)),
        radius: handPlace(part, this.window.width, this.window.height).radius };
  }

  private at(kind: Thing['kind'], { x, y }: Point): Thing | undefined {
    return this.things.find((thing) => thing.kind === kind && Math.hypot(thing.x - x, thing.y - y) <= TOLERANCE);
  }

  // the round button and the drawing of a hand, also while they are hidden
  hand(part: HandPart): { readonly circle: Thing; readonly drawing: Thing } | undefined {
    const captured = this.hands.get(part);
    if (captured !== undefined) return captured;
    const circle = this.at('circle', this.place(part));
    const drawing = this.at('graphics', this.place(part));
    if (circle !== undefined && drawing !== undefined) {
      this.hands.set(part, { circle, drawing });
      return { circle, drawing };
    }
    return undefined;
  }

  isShown(part: HandPart): boolean {
    const hand = this.hand(part);
    if (hand === undefined || !hand.circle.visible || !hand.drawing.visible) return false;
    if (this.room === 'hall' && part === 'pet' && this.pet !== undefined) {
      const place = this.place('pet');
      return Math.hypot(hand.circle.x - place.x, hand.circle.y - place.y) <= TOLERANCE;
    }
    return true;
  }

  isCrossedOut(part: HandPart): boolean {
    return this.hand(part)?.drawing.colors.includes(CROSSED_HAND_COLOR) ?? false;
  }

  walkTo(way: Way, part: HandPart): void {
    for (let step = 0; step < 1_000 && !this.isShown(part); step += 1) {
      this.hold(this.place(part).x < this.personX() ? 'left' : 'right', STEP_MS, STEP_MS);
    }
    expect(this.isShown(part), `the hand on "${part}"`).toBe(true);
  }

  // up to this many units of the 800x600 room from the middle of the hand
  walkNear(way: Way, part: HandPart, units: number): void {
    for (let step = 0; step < 2_000 && Math.abs(this.personX() - this.place(part).x) > units * this.unit; step += 1) {
      this.hold(way, FRAME_MS, FRAME_MS);
    }
    expect(Math.abs(this.personX() - this.place(part).x) / this.unit, `units from the hand on "${part}"`).toBeLessThanOrEqual(units);
  }

  tapHand(part: HandPart): void {
    this.tap(this.place(part));
  }

  // near the bottom of the door, far from the hand in its middle
  tapDoor(part: 'door' | 'leftDoor'): void {
    const box = portalBox(this.room, part, this.things.filter(({ kind, visible, alpha }) => kind === 'image' && visible && alpha > 0)
      .map((thing) => ({ ...thing, displayWidth: thing.width, displayHeight: thing.height }))) ?? expect.fail('the requested door must render');
    this.tap({ x: box.left + box.width / 2, y: box.top + 0.95 * box.height });
  }

  pictures(...pictures: readonly { readonly key: string }[]): readonly Thing[] {
    return this.things.filter(({ kind, key, visible }) => kind === 'image' && visible && pictures.some((picture) => picture.key === key));
  }
}

function nameOf({ width, height }: WindowSize): string {
  return `${width}x${height}`;
}

function expectHandWidths(game: Game, room: RoomName, width: number): void {
  for (const part of (HANDS[room] ?? []).filter((own) => !STORED_PARTS.includes(own))) {
    const hand = game.hand(part);
    expect(hand, `${room} in ${nameOf(game.window)}: the hand on "${part}"`).toBeDefined();
    expect(hand?.circle.width, `${room} in ${nameOf(game.window)}: width of the hand on "${part}"`).toBeCloseTo(width, 3);
    expect(hand?.circle.height, `${room} in ${nameOf(game.window)}: height of the hand on "${part}"`).toBeCloseTo(width, 3);
  }
}

function expectHalfTransparent({ circle, drawing }: { readonly circle: Thing; readonly drawing: Thing }, label: string): void {
  expect(circle.opacities(), `${label}: the fill and the border`).toHaveLength(2);
  expect(drawing.opacities().length, `${label}: the colors of the drawing`).toBeGreaterThan(0);
  for (const opacity of [...circle.opacities(), ...drawing.opacities()]) {
    expect(opacity, `${label}: opacity`).toBeCloseTo(HALF, 2);
  }
}

// the doors with a crossed-out hand
function crossedDoors(kimonoOn: boolean): readonly string[] {
  return ROOMS.flatMap((room) => {
    const game = new Game({ data: { room, kimonoOn } });
    return (HANDS[room] ?? []).filter((part) => game.isCrossedOut(part)).map((part) => `${room} ${part}`);
  }).sort();
}

describe('the size of a hand', () => {
  it('is 60 pixels on an iPad in both directions, in every room (TECH-128 AC5)', () => {
    for (const size of [IPAD_LANDSCAPE, IPAD_PORTRAIT]) {
      for (const room of ROOMS) {
        expectHandWidths(new Game({ data: { room }, size }), room, HAND_WIDTH);
      }
    }
  });

  it('is 60 pixels in a bigger window too, also after the window turns (TECH-128 AC5)', () => {
    const game = new Game({ size: IPAD_LANDSCAPE });
    for (const size of [DESKTOP, HUGE, IPAD_PORTRAIT]) {
      expectHandWidths(new Game({ size }), 'bedroom', HAND_WIDTH);
      game.resize(size);
      expectHandWidths(game, 'bedroom', HAND_WIDTH);
    }
  });

  it('shrinks with the room in a window smaller than 800x600 (TECH-128 AC5)', () => {
    for (const [size, width] of [
      [{ width: 800, height: 600 }, 60],
      [SMALL, 30],
      [VERY_WIDE, 48],
      [VERY_TALL, 24],
    ] as const) {
      expectHandWidths(new Game({ size }), 'bedroom', width);
    }
  });
});

describe('a hand', () => {
  it('is half transparent, with its border and its drawing, and the other buttons are not (TECH-128 AC6)', () => {
    for (const room of ROOMS) {
      const game = new Game({ data: { room } });
      for (const part of HANDS[room] ?? []) {
        const hand = game.hand(part);
        if (hand !== undefined) {
          expectHalfTransparent(hand, `${room}, the hand on "${part}"`);
        }
      }
      const { left, right, up, settings } = buttonLayout(game.window.width, game.window.height);
      const others = game.things.filter((thing) => [left, right, up, settings].some(({ x, y }) => Math.hypot(thing.x - x, thing.y - y) <= TOLERANCE));
      expect(others.length, `${room}: the other buttons`).toBeGreaterThanOrEqual(8);
      for (const { kind, alpha } of others) {
        expect(alpha, `${room}: a ${kind} of another button`).toBe(1);
      }
    }
  });

  it('is half transparent on a thing in open furniture too (TECH-128 AC6)', () => {
    const game = new Game({ data: { room: 'kitchen', from: 'hall' } });
    game.walkTo('right', 'wallCabinet');

    game.tapHand('wallCabinet');

    const plate = game.hand('plate');
    expect(plate, 'the hand on the plate').toBeDefined();
    if (plate !== undefined) {
      expectHalfTransparent(plate, 'the hand on the plate');
    }
  });

  it('shows in each step of a walk only while the character is within half a door of it, for a child and a grown-up (TECH-128 AC7)', () => {
    for (const age of [CHILD_AGE, ADULT_AGE]) {
      for (const room of ['bedroom', 'hall', 'kitchen', 'toilet'] as const) {
        const game = new Game({ data: { room }, size: WIDE, age });
        const parts = (HANDS[room] ?? []).filter((part) => game.hand(part) !== undefined);
        const reach = HAND_REACH * game.unit;
        const seen = new Set<string>();
        game.hold('left', LONG_WALK_MS, LONG_FRAME_MS);
        for (let step = 0; step < 400; step += 1) {
          game.hold('right', STEP_MS, STEP_MS);
          const person = game.personX();
          for (const part of parts) {
            const away = Math.abs(person - game.place(part).x);
            if (Math.abs(away - reach) > TOLERANCE) {
              expect(game.isShown(part), `${room}, age ${age}, ${away / game.unit} units from the hand on "${part}"`).toBe(away < reach);
              seen.add(`${part} ${away < reach ? 'at' : 'away'}`);
            }
          }
        }
        expect(seen.size, `${room}, age ${age}: hands reached and left`).toBe(2 * parts.length);
      }
    }
  });

  it('takes no tap, and its door takes none, while the character is farther away (TECH-128 AC7)', () => {
    const game = new Game({ data: { room: 'hall', from: 'bedroom' } });
    game.walkNear('left', 'leftDoor', HAND_REACH + 15);

    game.tapHand('leftDoor');
    game.tapDoor('leftDoor');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened from farther away').toEqual([]);
    expect(game.pictures(DOOR_OPEN), 'doors opened from farther away').toEqual([]);

    game.walkNear('left', 'leftDoor', HAND_REACH - 10);
    game.tapDoor('leftDoor');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'rooms opened at the door').toEqual(['bedroom']);
  });

  it('can be reached by the character at every age and in every window (TECH-128 AC7)', () => {
    for (const age of [CHILD_AGE, 10, 18, ADULT_AGE, 50]) {
      for (const size of EVERY_WINDOW) {
        for (const room of ['bedroom', 'hall', 'kitchen', 'toilet', 'varketili'] as const) {
          const game = new Game({ data: { room }, size, age });
          game.hold('left', LONG_WALK_MS, LONG_FRAME_MS);
          const leftmost = game.personX();
          game.hold('right', LONG_WALK_MS, LONG_FRAME_MS);
          const rightmost = game.personX();
          for (const part of HANDS[room] ?? []) {
            const { x } = game.place(part);
            const nearest = Math.min(Math.max(x, leftmost), rightmost);
            expect(Math.abs(x - nearest) / game.unit, `age ${age}, ${room} in ${nameOf(size)}: units to the hand on "${part}"`).toBeLessThan(HAND_REACH);
          }
        }
      }
    }
  });
});

describe('a crossed-out hand', () => {
  it('shows on the kitchen door out of the flat in home clothes, and not in the kimono, in which the door opens (TECH-128 AC2)', () => {
    const atHome = new Game({ data: { room: 'kitchen', from: 'hall' } });
    atHome.walkTo('right', 'door');
    expect(atHome.isCrossedOut('door'), 'in home clothes').toBe(true);

    const inKimono = new Game({ data: { room: 'kitchen', from: 'hall', kimonoOn: true } });
    inKimono.walkTo('right', 'door');
    expect(inKimono.isCrossedOut('door'), 'in the kimono').toBe(false);
    inKimono.tapHand('door');
    inKimono.run(DOOR_TIME_MS);
    expect(inKimono.opened, 'rooms opened in the kimono').toEqual(['corridor']);
  });

  it('stays on the closed kitchen door after taps on it and on the door in home clothes (TECH-128 AC2)', () => {
    const game = new Game({ data: { room: 'kitchen', from: 'hall', carried: 'plate' } });
    game.walkTo('right', 'door');

    for (let tap = 0; tap < 3; tap += 1) {
      game.tapHand('door');
      game.tapDoor('door');
      game.run(DOOR_TIME_MS);
    }

    expect(game.isShown('door'), 'the hand after the taps').toBe(true);
    expect(game.isCrossedOut('door'), 'the crossed-out hand after the taps').toBe(true);
    expect(game.opened, 'rooms opened').toEqual([]);
    expect(game.pictures(DOOR), 'closed doors').toHaveLength(2);
    expect(game.pictures(DOOR_OPEN), 'open doors').toEqual([]);
  });

  it('shows on the club door, which stays closed after taps on it and on the door, in any clothes (TECH-128 AC3)', () => {
    for (const kimonoOn of [false, true]) {
      const game = new Game({ data: { room: 'clubStreet', from: 'universityStreet', kimonoOn } });
      game.walkTo('left', 'leftDoor');
      expect(game.isCrossedOut('leftDoor'), `kimono ${kimonoOn}: the hand on the club door`).toBe(true);

      game.tapHand('leftDoor');
      game.tapDoor('leftDoor');
      game.run(DOOR_TIME_MS);

      expect(game.pictures(CLUB_DOOR), `kimono ${kimonoOn}: the closed club door`).toHaveLength(1);
      expect(game.opened, `kimono ${kimonoOn}: rooms opened`).toEqual([]);
      expect(game.isShown('leftDoor') && game.isCrossedOut('leftDoor'), `kimono ${kimonoOn}: the hand after the taps`).toBe(true);
    }
  });

  it('shows on no other door and on no other thing (TECH-128 AC2, AC3)', () => {
    expect(crossedDoors(false), 'in home clothes').toEqual(['clubStreet leftDoor', 'kitchen door']);
    expect(crossedDoors(true), 'in the kimono').toEqual(['clubStreet leftDoor']);
  });
});
