import { describe, expect, it, vi } from 'vitest';

import { BOY, GIRL } from '../assets';
import type { Character, Gender } from '../character';
import { type ButtonName, buttonLayout, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const ROOM_PICTURES = 5;
const FRAME_MS = 16;
const SHORT_MS = 160;
// up to about the top of a grown-up's jump
const JUMP_RISE_MS = 288;
// longer than any jump and than several steps
const LONG_MS = 3_000;
// longer than any jump and than one step
const JUMP_AND_STEP_MS = 1_500;
// longer than a walk through the widest window
const LONG_WALK_MS = 60_000;
const YOUNGEST_AGE = 3;
const ADULT_AGE = 30;
const OLDEST_AGE = 50;
const ONE_AGE_OF_EACH_GROUP = [YOUNGEST_AGE, 10, 15, 20, ADULT_AGE, OLDEST_AGE];
const GENDERS: readonly Gender[] = ['girl', 'boy'];
const STANDING_URL: Readonly<Record<Gender, string>> = { girl: GIRL.url, boy: BOY.url };
// in the 400x400 frame of a person the body is 240 wide, and the hair of a woman starts at y 6
const DRAWN_WIDTH_SHARE = 240 / 400;
const HAIR_TOP_SHARE = 6 / 400;
// an elbow or a hand may reach this little over the edge of the window
const REACH_SHARE = 10 / 400;
const TOLERANCE = 0.5;

// a finger for each button; the room knows a finger by its object
const FINGERS: Readonly<Record<ButtonName, { readonly id: number }>> = { left: { id: 1 }, right: { id: 2 }, up: { id: 3 } };

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

type WindowSize = { readonly width: number; readonly height: number };

// with free space on both sides of the person
const WIDE: WindowSize = { width: 2400, height: 800 };
const FOUR_TO_THREE: WindowSize = { width: 1024, height: 768 };
const EVERY_WINDOW: readonly WindowSize[] = [
  FOUR_TO_THREE,
  { width: 1180, height: 820 },
  { width: 820, height: 1180 },
  { width: 3840, height: 480 },
  { width: 320, height: 2160 },
];

type Handler = (...args: unknown[]) => void;
type Listener = { readonly event: string; readonly handler: Handler };
type Picture = {
  url: string;
  x: number;
  y: number;
  displayWidth: number;
  displayHeight: number;
  tint: number | undefined;
  visible: boolean;
  flipX: boolean;
};
type Circle = { x: number; y: number; readonly listeners: Listener[] };
type Command = { readonly method: string; readonly args: readonly unknown[] };
type Drawing = { x: number; y: number; scaleX: number; scaleY: number; visible: boolean; commands: Command[] };
type Point = { readonly x: number; readonly y: number };
type Room = ReturnType<typeof openRoom>;

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// the numbers of these shapes are points one after another; the other shapes start with the point of their middle or corner
const POINT_COUNTS: Readonly<Record<string, number>> = { lineBetween: 2, fillTriangle: 3, strokeTriangle: 3 };
const NO_POINTS = /Style$/;

function pointsOf(value: unknown): readonly Point[] {
  if (Array.isArray(value)) {
    return value.flatMap(pointsOf);
  }
  if (typeof value !== 'object' || value === null) {
    return [];
  }
  const x: unknown = Reflect.get(value, 'x');
  const y: unknown = Reflect.get(value, 'y');
  return typeof x === 'number' && typeof y === 'number' ? [{ x, y }] : [];
}

function commandPoints({ method, args }: Command): readonly Point[] {
  if (NO_POINTS.test(method)) {
    return [];
  }
  const numbers = args.filter((arg) => typeof arg === 'number');
  const pairs = numbers.length < 2 ? 0 : (POINT_COUNTS[method] ?? 1);
  return [...Array.from({ length: pairs }, (_, i) => ({ x: numbers[2 * i] ?? Number.NaN, y: numbers[2 * i + 1] ?? Number.NaN })), ...args.flatMap(pointsOf)];
}

function openRoom(gender: Gender, age: number, size: WindowSize = WIDE) {
  const character: Character = { gender, name: 'Nika', age, belt: 'white', floor: 1, kimono: 'white', pet: 'none' };
  const urls = new Map<string, string>();
  const images: Picture[] = [];
  const circles: Circle[] = [];
  const drawings: Drawing[] = [];
  const scene = new TrainingScene();
  let now = 1_000;

  const image = (x: number, y: number, key: string): object => {
    const picture: Picture = {
      url: urls.get(key) ?? '',
      x,
      y,
      displayWidth: 0,
      displayHeight: 0,
      tint: undefined,
      visible: true,
      flipX: false,
    };
    images.push(picture);
    const self: object = withFallback(
      Object.assign(picture, {
        setPosition: (newX = 0, newY = newX) => Object.assign(picture, { x: newX, y: newY }) && self,
        setX: (newX: number) => Object.assign(picture, { x: newX }) && self,
        setY: (newY: number) => Object.assign(picture, { y: newY }) && self,
        setDisplaySize: (displayWidth: number, displayHeight: number) => Object.assign(picture, { displayWidth, displayHeight }) && self,
        setTint: (tint: number) => Object.assign(picture, { tint }) && self,
        setVisible: (visible: boolean) => Object.assign(picture, { visible }) && self,
        setFlipX: (flipX: boolean) => Object.assign(picture, { flipX }) && self,
        setFlip: (flipX: boolean) => Object.assign(picture, { flipX }) && self,
        resetFlip: () => Object.assign(picture, { flipX: false }) && self,
        setTexture: (newKey: string) => Object.assign(picture, { url: urls.get(newKey) ?? '' }) && self,
      }),
    );
    return self;
  };
  const circle = (): object => {
    const button: Circle = { x: 0, y: 0, listeners: [] };
    circles.push(button);
    const self: object = withFallback(
      Object.assign(button, {
        setPosition: (x = 0, y = x) => Object.assign(button, { x, y }) && self,
        on: (event: string, handler: Handler) => button.listeners.push({ event, handler }) && self,
      }),
    );
    return self;
  };
  const graphics = (): object => {
    const drawing: Drawing = { x: 0, y: 0, scaleX: 1, scaleY: 1, visible: true, commands: [] };
    drawings.push(drawing);
    const handle = Object.assign(drawing, {
      clear: () => Object.assign(drawing, { commands: [] }) && self,
      setPosition: (x = 0, y = x) => Object.assign(drawing, { x, y }) && self,
      setScale: (scaleX = 1, scaleY = scaleX) => Object.assign(drawing, { scaleX, scaleY }) && self,
      setVisible: (visible: boolean) => Object.assign(drawing, { visible }) && self,
      setDepth: () => self,
    });
    const self: object = new Proxy(handle, {
      get: (target, property) =>
        property in target || property === 'then'
          ? Reflect.get(target, property)
          : (...args: unknown[]) => drawing.commands.push({ method: String(property), args: args.map((arg) => (typeof arg === 'object' ? structuredClone(arg) : arg)) }) && self,
    });
    return self;
  };
  Object.assign(scene, {
    scale: withFallback({ ...size }),
    events: withFallback({}),
    add: withFallback({ image, circle, graphics }),
    // the first load of a key wins, as in Phaser
    load: withFallback({ svg: (key: string, url: string) => urls.set(key, urls.get(key) ?? url) }),
    registry: { get: () => character, has: () => true },
  });
  scene.preload();
  scene.create();

  const frame = (ms: number = FRAME_MS): void => {
    now += ms;
    scene.update(now, ms);
  };
  const fire = (name: ButtonName, event: 'pointerdown' | 'pointerup'): void => {
    const place = buttonLayout(size.width, size.height)[name];
    const button = circles.find(({ x, y }) => Math.hypot(x - place.x, y - place.y) < 1);
    expect(button, `a round button "${name}" at its place`).toBeDefined();
    for (const { event: own, handler } of button?.listeners ?? []) {
      if (own === event) {
        handler(FINGERS[name]);
      }
    }
  };
  // the icon of the settings button is a drawing too, in the middle of its button
  const limbDrawings = (): readonly Drawing[] => {
    const { settings } = buttonLayout(size.width, size.height);
    const limbs = drawings.filter(({ x, y }) => Math.hypot(x - settings.x, y - settings.y) >= 1);
    expect(drawings.length - limbs.length, 'icons of the settings button').toBe(1);
    return limbs.filter(({ visible }) => visible);
  };
  const commands = (): readonly Command[] => limbDrawings().flatMap((drawing) => drawing.commands);

  return {
    size,
    // what the player sees of the person's pictures, back to front; the body is the first
    pictures: () =>
      images
        .slice(ROOM_PICTURES)
        .filter(({ visible }) => visible)
        .map(({ url, x, y, displayWidth, displayHeight, tint, flipX }) => ({ url, x, y, displayWidth, displayHeight, tint, flipX })),
    strokes: () => commands().filter(({ method }) => !NO_POINTS.test(method)),
    colours: () => commands().flatMap(({ method, args }) => (NO_POINTS.test(method) ? args : [])),
    // the joints and the ends of the arms and legs, in window pixels
    limbPoints: (): readonly Point[] =>
      limbDrawings().flatMap((drawing) =>
        drawing.commands.flatMap(commandPoints).map(({ x, y }) => ({ x: drawing.x + drawing.scaleX * x, y: drawing.y + drawing.scaleY * y })),
      ),
    press: (name: ButtonName): void => fire(name, 'pointerdown'),
    lift: (name: ButtonName): void => fire(name, 'pointerup'),
    frame,
    run: (ms: number): void => {
      for (let passed = 0; passed < ms; passed += FRAME_MS) {
        frame();
      }
    },
  };
}

function bodyOf(room: Room): Omit<Picture, 'visible'> {
  const [body] = room.pictures();
  expect(body, 'the person in the room').toBeDefined();
  if (body === undefined) {
    throw new Error('no person');
  }
  return body;
}

function lookOf(room: Room) {
  return room.pictures().map(({ url, tint, flipX, displayWidth, displayHeight }) => ({ url, tint, flipX, displayWidth, displayHeight }));
}

function expectMovingFigure(room: Room, gender: Gender, label: string): void {
  const { url } = bodyOf(room);
  expect(url, `${label}: another body than the standing one`).not.toBe(STANDING_URL[gender]);
  expect(url, `${label}: a loaded picture`).not.toBe('');
  expect(room.strokes().length, `${label}: drawn arms and legs`).toBeGreaterThan(0);
  expect(room.limbPoints().length, `${label}: joints of the arms and legs`).toBeGreaterThan(0);
}

function expectStandingFigure(room: Room, look: ReturnType<typeof lookOf>, label: string): void {
  expect(lookOf(room), `${label}: the standing pictures`).toEqual(look);
  expect(room.strokes(), `${label}: no drawn arms and legs`).toEqual([]);
}

function limbSpread(room: Room): number {
  const xs = room.limbPoints().map(({ x }) => x);
  return Math.max(...xs) - Math.min(...xs);
}

// how far down the body the highest joint is, in body heights
function highestJoint(room: Room): number {
  const { y, displayHeight } = bodyOf(room);
  return (Math.min(...room.limbPoints().map((point) => point.y)) - y) / displayHeight;
}

function expectInWindow(room: Room, label: string): void {
  const { x, y, displayWidth, displayHeight } = bodyOf(room);
  const { width, height } = room.size;
  const where = `${label} in ${width}x${height}`;
  const side = ((1 - DRAWN_WIDTH_SHARE) / 2) * displayWidth;
  const reach = REACH_SHARE * displayWidth;
  const limbs = room.limbPoints();
  const ys = [y + HAIR_TOP_SHARE * displayHeight, ...limbs.map((point) => point.y)];

  expect(Math.min(x + side, ...limbs.map((point) => point.x + reach)), `${where}: left`).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(Math.max(x + displayWidth - side, ...limbs.map((point) => point.x - reach)), `${where}: right`).toBeLessThanOrEqual(width + TOLERANCE);
  expect(Math.min(...ys), `${where}: top`).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(Math.max(...ys), `${where}: bottom`).toBeLessThanOrEqual(height + TOLERANCE);
}

function isWhite(svg: string): boolean {
  return /(?:fill|stroke)\s*[=:]\s*["']?\s*(?:#fff(?:fff)?\b|white\b)/i.test(svg);
}

function isBlue(colour: unknown): boolean {
  if (typeof colour !== 'number') {
    return false;
  }
  const [r, g, b] = [(colour >> 16) & 0xff, (colour >> 8) & 0xff, colour & 0xff];
  return b > g && g >= r && b - r >= 50;
}

function svgText(url: string): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  return path === undefined ? '' : (IMAGE_SVG_TEXTS[path] ?? '');
}

describe('the moving player in the training room', () => {
  it('swings its arms and legs while it walks, and hides them when it stands (AC1)', () => {
    const room = openRoom('boy', ADULT_AGE);
    const standing = lookOf(room);
    room.press('left');
    // at the edge of the window only the arms and legs still move
    room.frame(LONG_WALK_MS);
    const spreads: number[] = [];
    for (let passed = 0; passed < LONG_MS; passed += FRAME_MS) {
      room.frame();
      expectMovingFigure(room, 'boy', 'in a walk');
      spreads.push(limbSpread(room));
    }

    expect(Math.max(...spreads) / Math.min(...spreads), 'widest against closest legs').toBeGreaterThan(1.1);
    room.lift('left');
    room.frame();
    expectStandingFigure(room, standing, 'after the walk');
  });

  it('turns its pictures to the left and to the right at once, and back to the player when it stops (AC2)', () => {
    for (const gender of GENDERS) {
      const room = openRoom(gender, ADULT_AGE);
      const standing = lookOf(room);
      const sides: string[] = [];
      for (const { name, flipX } of [
        { name: 'left', flipX: true },
        { name: 'right', flipX: false },
      ] as const) {
        room.press(name);
        room.frame();

        expectMovingFigure(room, gender, `${gender}, ${name}`);
        expect(new Set(room.pictures().map((picture) => picture.flipX)), `${gender}, ${name}: every picture turned`).toEqual(new Set([flipX]));
        sides.push(bodyOf(room).url);
        room.lift(name);
        room.frame();
        expectStandingFigure(room, standing, `${gender} after a walk ${name}`);
      }
      expect(sides[0], `${gender}: one side picture, mirrored`).toBe(sides[1]);
    }
  });

  it('faces the player and stands while left and right are both held after a walk (AC2)', () => {
    const room = openRoom('girl', ADULT_AGE);
    const standing = lookOf(room);
    room.press('left');
    room.run(SHORT_MS);
    expectMovingFigure(room, 'girl', 'in the walk');

    room.press('right');
    room.frame();

    expectStandingFigure(room, standing, 'both held');
  });

  it('throws its arms up in a jump on the spot and in a walk, and stands as before after the landing (AC3)', () => {
    const room = openRoom('girl', ADULT_AGE);
    const standing = lookOf(room);
    room.press('left');
    room.run(SHORT_MS);
    expectMovingFigure(room, 'girl', 'in the walk');
    const walkingJoint = highestJoint(room);
    const side = bodyOf(room).url;

    room.press('up');
    room.run(JUMP_RISE_MS);
    expectMovingFigure(room, 'girl', 'in a jump of a walk');
    expect(bodyOf(room).url, 'turned in the air').toBe(side);
    expect(highestJoint(room), 'hands in a jump of a walk').toBeLessThan(walkingJoint - 0.05);
    room.lift('left');
    room.run(LONG_MS);
    expectStandingFigure(room, standing, 'after the first jump');

    room.press('up');
    room.run(JUMP_RISE_MS);
    expectMovingFigure(room, 'girl', 'in a jump on the spot');
    expect(bodyOf(room).url, 'it faces the player').not.toBe(side);
    expect(highestJoint(room), 'hands in a jump on the spot').toBeLessThan(walkingJoint - 0.05);
    room.run(LONG_MS);
    expectStandingFigure(room, standing, 'after the second jump');
  });

  it('keeps its white T-shirt, blue trousers, hair, age details and height in a walk and a jump at every age (AC8)', () => {
    for (const gender of GENDERS) {
      for (const age of ONE_AGE_OF_EACH_GROUP) {
        for (const move of ['left', 'right', 'up'] as const) {
          const label = `${gender} of ${age}, ${move}`;
          const room = openRoom(gender, age);
          const standing = lookOf(room);
          // after the body and the clothes
          const hairAndDetails = standing.slice(2).map(({ url, tint }) => ({ url, tint }));
          const { displayWidth, displayHeight } = bodyOf(room);

          room.press(move);
          room.run(SHORT_MS);

          expectMovingFigure(room, gender, label);
          expect(isWhite(svgText(bodyOf(room).url)), `${label}: white T-shirt`).toBe(true);
          expect(room.colours().some(isBlue), `${label}: blue trousers`).toBe(true);
          expect(
            room
              .pictures()
              .slice(1)
              .map(({ url, tint }) => ({ url, tint })),
            `${label}: hair and age details`,
          ).toEqual(hairAndDetails);
          for (const picture of room.pictures()) {
            expect(picture.displayWidth, `${label}: width`).toBe(displayWidth);
            expect(picture.displayHeight, `${label}: height`).toBe(displayHeight);
          }
          room.lift(move);
          room.run(LONG_MS);
          expectStandingFigure(room, standing, `${label}, at the end`);
        }
      }
    }
  });

  it('stays whole in the window at both edges and at the top of a jump, with its hands and feet, in every window shape (AC8)', () => {
    for (const size of EVERY_WINDOW) {
      for (const gender of GENDERS) {
        for (const age of [YOUNGEST_AGE, ADULT_AGE]) {
          for (const name of ['left', 'right'] as const) {
            const label = `${gender} of ${age} at the ${name} edge`;
            const room = openRoom(gender, age, size);
            room.press(name);
            room.frame(LONG_WALK_MS);
            expectMovingFigure(room, gender, label);
            for (const jump of ['in a walk', 'on the spot']) {
              room.press('up');
              for (let passed = 0; passed < JUMP_AND_STEP_MS; passed += 2 * FRAME_MS) {
                room.frame(2 * FRAME_MS);
                expectInWindow(room, `${label}, jump ${jump}`);
              }
              room.lift(name);
            }
          }
        }
      }
    }
  });
});
