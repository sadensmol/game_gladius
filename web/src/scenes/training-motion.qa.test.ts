import { describe, expect, it, vi } from 'vitest';

import { BOY, GIRL } from '../assets';
import { CHARACTER_REGISTRY_KEY, type Character, type Gender } from '../character';
import { nativeHud } from '../qa/school98/native-hud';
import { type ButtonName, buttonLayout, type RoomName, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

// these tests draw thousands of frames, so a busy machine needs more than the usual 5 seconds
vi.setConfig({ testTimeout: 30_000 });

const FRAME_MS = 16;
// short enough to follow a foot from frame to frame
const FINE_FRAME_MS = 4;
const SHORT_MS = 160;
// up to about the top of a grown-up's jump
const JUMP_RISE_MS = 288;
// longer than any jump and than several steps
const LONG_MS = 3_000;
// longer than any jump
const JUMP_AND_LANDING_MS = 800;
// longer than any jump and than one step
const JUMP_AND_STEP_MS = 1_500;
// longer than a walk through the widest window
const LONG_WALK_MS = 60_000;
// the long walks take seconds of pure calculation, and several times longer on a busy machine
const LONG_WALKS_TIMEOUT_MS = 60_000;
const YOUNGEST_AGE = 3;
const ADULT_AGE = 30;
const OLDEST_AGE = 50;
const ONE_AGE_OF_EACH_GROUP = [YOUNGEST_AGE, 10, 15, 20, ADULT_AGE, OLDEST_AGE];
const GENDERS: readonly Gender[] = ['girl', 'boy'];
const STANDING_URL: Readonly<Record<Gender, string>> = { girl: GIRL.url, boy: BOY.url };
// in the 400x400 frame of a person the body is 240 wide, and the hair of a woman starts at y 6
const DRAWN_WIDTH_SHARE = 240 / 400;
const HAIR_TOP_SHARE = 6 / 400;
// in the same frame, the middle, the shoulders, and the line on which the soles stand
const PERSON_FRAME = 400;
const MIDDLE = 200;
const SHOULDERS = 154;
const SOLES = 387;
const HAND_RADIUS = 13;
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
type View = 'front' | 'side';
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

function openRoom(gender: Gender, age: number, size: WindowSize = WIDE, roomName: RoomName = 'bedroom') {
  const character: Character = { gender, name: 'Nika', age, belt: 'white', floor: 1, kimono: 'white', pet: 'none' };
  const urls = new Map<string, string>();
  const images: Picture[] = [];
  const circles: Circle[] = [];
  const drawings: Drawing[] = [];
  // what is drawn before the first button belongs to the person; the icons come after it
  let limbDrawingCount: number | undefined;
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
    limbDrawingCount ??= drawings.length;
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
    registry: { get: (key: string) => key === CHARACTER_REGISTRY_KEY ? character : undefined, has: (key: string) => key === CHARACTER_REGISTRY_KEY },
  });
  const hud = nativeHud(scene);
  Object.assign(scene, { scene: hud.plugin });
  scene.preload();
  scene.create({ room: roomName });
  const firstPersonPicture = images.findIndex(({ url }) => url === STANDING_URL[gender]);

  const frame = (ms: number = FRAME_MS): void => {
    now += ms;
    scene.update(now, ms);
    hud.update();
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
  const limbDrawings = (): readonly Drawing[] => drawings.slice(0, limbDrawingCount).filter(({ visible }) => visible);
  const commands = (): readonly Command[] => limbDrawings().flatMap((drawing) => drawing.commands);

  return {
    size,
    // what the player sees of the person's pictures, back to front; the body is the first
    pictures: () =>
      images
        .slice(firstPersonPicture)
        .filter(({ visible }) => visible)
        .map(({ url, x, y, displayWidth, displayHeight, tint, flipX }) => ({ url, x, y, displayWidth, displayHeight, tint, flipX })),
    strokes: () => commands().filter(({ method }) => !NO_POINTS.test(method)),
    colours: () => commands().flatMap(({ method, args }) => (NO_POINTS.test(method) ? args : [])),
    // the joints and the ends of the arms and legs, in window pixels
    limbPoints: (): readonly Point[] =>
      limbDrawings().flatMap((drawing) =>
        drawing.commands.flatMap(commandPoints).map(({ x, y }) => ({ x: drawing.x + drawing.scaleX * x, y: drawing.y + drawing.scaleY * y })),
      ),
    // every drawn ellipse or circle of the person, in the order of drawing: what is behind comes first
    rounds: (method: 'fillEllipse' | 'fillCircle') =>
      limbDrawings().flatMap((drawing) =>
        drawing.commands
          .filter((command) => command.method === method)
          .map(({ args }) => {
            const [x = Number.NaN, y = Number.NaN, size = Number.NaN, height = size] = args.filter((arg) => typeof arg === 'number');
            return { x: drawing.x + drawing.scaleX * x, y: drawing.y + drawing.scaleY * y, size, height: drawing.scaleY * height };
          }),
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

function expectMovingFigure(room: Room, gender: Gender, view: View, label: string): void {
  const expected = IMAGE_SVG_URLS[`../assets/images/${gender}-moving-${view}.svg`];
  expect(expected, `${label}: a picture of a moving ${gender}, ${view}`).toBeDefined();
  expect(bodyOf(room).url, `${label}: body of a moving ${gender}, ${view}`).toBe(expected);
  expect(room.strokes().length, `${label}: drawn arms and legs`).toBeGreaterThan(0);
  expect(room.limbPoints().length, `${label}: joints of the arms and legs`).toBeGreaterThan(0);
}

// the middle of each hand and foot: in a walk the far one first, facing the player the one on the right of the window first
function limbsOf(room: Room, label: string) {
  const { x: left, y: top, displayWidth } = bodyOf(room);
  const unit = displayWidth / PERSON_FRAME;
  // in the frame of the person's pictures
  const inFrame = ({ x, y }: Point): Point => ({ x: (x - left) / unit, y: (y - top) / unit });
  const [shadow, ...feet] = room.rounds('fillEllipse').map(({ x, y, height }) => ({ x, y, sole: y + height / 2 }));
  const hands = room.rounds('fillCircle').filter(({ size }) => size === HAND_RADIUS);
  const [firstFoot, secondFoot] = feet;
  const [firstHand, secondHand] = hands;
  expect([feet.length, hands.length], `${label}: two feet besides the shadow, and two hands`).toEqual([2, 2]);
  if (shadow === undefined || firstFoot === undefined || secondFoot === undefined || firstHand === undefined || secondHand === undefined) {
    throw new Error(`${label}: no arms and legs`);
  }
  return {
    shadow,
    // in window pixels
    soles: [firstFoot, secondFoot].map(({ x, sole }) => ({ x, y: sole })),
    feet: [inFrame({ x: firstFoot.x, y: firstFoot.sole }), inFrame({ x: secondFoot.x, y: secondFoot.sole })] as const,
    hands: [inFrame(firstHand), inFrame(secondHand)] as const,
  };
}

// the line in the window on which the soles of a standing person are
function floorLine(room: Room): number {
  const { y, displayHeight } = bodyOf(room);
  return y + (SOLES / PERSON_FRAME) * displayHeight;
}

function byX(points: readonly Point[]): readonly Point[] {
  return [...points].sort((one, other) => one.x - other.x);
}

// how far the feet move against the body between two frames, in units of the person's frame
function footMove(before: readonly Point[], after: readonly Point[]): number {
  return Math.max(...after.map(({ x, y }, i) => Math.hypot(x - (before[i]?.x ?? Number.NaN), y - (before[i]?.y ?? Number.NaN))));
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

describe('the moving player in the training room', { timeout: LONG_WALKS_TIMEOUT_MS }, () => {
  it('swings its arms and legs while it walks, and hides them when it stands (AC1)', () => {
    const room = openRoom('boy', ADULT_AGE);
    const standing = lookOf(room);
    room.press('left');
    // at the edge of the window only the arms and legs still move
    room.frame(LONG_WALK_MS);
    const spreads: number[] = [];
    for (let passed = 0; passed < LONG_MS; passed += FRAME_MS) {
      room.frame();
      expectMovingFigure(room, 'boy', 'side', 'in a walk');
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

        expectMovingFigure(room, gender, 'side', `${gender}, ${name}`);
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
    expectMovingFigure(room, 'girl', 'side', 'in the walk');

    room.press('right');
    room.frame();

    expectStandingFigure(room, standing, 'both held');
  });

  it('throws its arms up in a jump on the spot and in a walk, and stands as before after the landing (AC3)', () => {
    const room = openRoom('girl', ADULT_AGE);
    const standing = lookOf(room);
    room.press('left');
    room.run(SHORT_MS);
    expectMovingFigure(room, 'girl', 'side', 'in the walk');
    const walkingJoint = highestJoint(room);
    const side = bodyOf(room).url;

    room.press('up');
    room.run(JUMP_RISE_MS);
    expectMovingFigure(room, 'girl', 'side', 'in a jump of a walk');
    expect(bodyOf(room).url, 'turned in the air').toBe(side);
    expect(highestJoint(room), 'hands in a jump of a walk').toBeLessThan(walkingJoint - 0.05);
    room.lift('left');
    room.run(LONG_MS);
    expectStandingFigure(room, standing, 'after the first jump');

    room.press('up');
    room.run(JUMP_RISE_MS);
    expectMovingFigure(room, 'girl', 'front', 'in a jump on the spot');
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

          expectMovingFigure(room, gender, move === 'up' ? 'front' : 'side', label);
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
            expectMovingFigure(room, gender, 'side', label);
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

  it('puts one foot before the other in turns, with each hand against the foot of its side, next to its body, in both rooms (AC1)', () => {
    for (const roomName of ['bedroom', 'hall'] as const) {
      for (const [gender, age] of [
        ['boy', YOUNGEST_AGE],
        ['girl', ADULT_AGE],
        ['girl', OLDEST_AGE],
      ] as const) {
        const walks = ([1, -1] as const).map((direction) => {
          const label = `${gender} of ${age}, walk ${direction} in the ${roomName}`;
          const room = openRoom(gender, age, WIDE, roomName);
          const floor = floorLine(room);
          room.press(direction === 1 ? 'right' : 'left');
          room.frame();
          expectMovingFigure(room, gender, 'side', label);
          const frames = Array.from({ length: LONG_MS / FRAME_MS }, () => {
            room.frame();
            return limbsOf(room, label);
          });

          for (const { soles, feet, hands } of frames) {
            expect(Math.max(...soles.map(({ y }) => y)), `${label}: the lower foot is on the floor`).toBeCloseTo(floor, 1);
            for (const { x, y } of feet) {
              expect(Math.abs(x - MIDDLE), `${label}: a foot is under the body`).toBeLessThan(100);
              expect(y, `${label}: a foot is at the end of a leg`).toBeGreaterThan(SOLES - 60);
            }
            for (const { x, y } of hands) {
              expect(Math.abs(x - MIDDLE), `${label}: a hand is beside the body`).toBeLessThan(110);
              expect(y, `${label}: a hand hangs`).toBeGreaterThan(SHOULDERS + 60);
            }
          }
          const leads = frames.map(({ feet: [far, near], hands: [farHand, nearHand] }) => ({
            foot: direction * (near.x - far.x),
            hand: direction * (nearHand.x - farHand.x),
          }));
          const longest = Math.max(...leads.map(({ foot }) => foot));
          expect(longest, `${label}: the near foot in front`).toBeGreaterThan(30);
          expect(Math.min(...leads.map(({ foot }) => foot)), `${label}: then the far foot in front`).toBeLessThan(-30);
          for (const { foot, hand } of leads.filter((lead) => Math.abs(lead.foot) > 0.8 * longest)) {
            expect(Math.sign(hand), `${label}: the hand of the front foot is behind`).toBe(-Math.sign(foot));
          }
          return frames;
        });

        const [right = [], left = []] = walks;
        right.forEach(({ feet, hands }, i) => {
          for (const [own, other] of [
            [feet, left[i]?.feet],
            [hands, left[i]?.hands],
          ] as const) {
            const mirrored = byX((other ?? []).map(({ x, y }) => ({ x: 2 * MIDDLE - x, y })));
            byX(own).forEach(({ x, y }, k) => {
              expect(mirrored[k]?.x, `${gender} of ${age} in the ${roomName}: a walk to the left is the mirror of one to the right`).toBeCloseTo(x, 3);
              expect(mirrored[k]?.y, `${gender} of ${age} in the ${roomName}: at the same height`).toBeCloseTo(y, 3);
            });
          }
        });
      }
    }
  });

  it('keeps the foot on the floor in its place while the body moves over it (AC1)', () => {
    for (const [gender, age] of [
      ['boy', YOUNGEST_AGE],
      ['boy', ADULT_AGE],
      ['girl', OLDEST_AGE],
    ] as const) {
      const label = `${gender} of ${age}`;
      const room = openRoom(gender, age);
      const floor = floorLine(room);
      room.press('left');
      room.frame(FINE_FRAME_MS);
      expectMovingFigure(room, gender, 'side', label);
      const start = bodyOf(room).x;
      // a sole this near to the floor looks as if it stands on it
      const height = 0.005 * bodyOf(room).displayHeight;
      const steps = Array.from({ length: 500 }, () => {
        room.frame(FINE_FRAME_MS);
        return limbsOf(room, label).soles;
      });

      expect(start - bodyOf(room).x, `${label}: it walked`).toBeGreaterThan(100);
      const planted = steps.slice(1).filter((soles, i) =>
        soles.some(({ x, y }, foot) => Math.abs(y - floor) < height && Math.abs(x - (steps[i]?.[foot]?.x ?? Number.NaN)) < 0.05),
      );
      // only the frames in which the feet change places have no resting foot
      expect(planted.length / (steps.length - 1), `${label}: share of the frames with a resting foot`).toBeGreaterThan(0.95);
    }
  });

  it('bends its legs and lifts its hands at the top of a jump on the spot, over its shadow on the floor (AC3)', () => {
    for (const gender of GENDERS) {
      for (const age of [YOUNGEST_AGE, ADULT_AGE, OLDEST_AGE]) {
        const label = `${gender} of ${age}`;
        const room = openRoom(gender, age);
        const floor = floorLine(room);
        room.press('up');
        room.frame();
        expectMovingFigure(room, gender, 'front', label);
        let top = { y: bodyOf(room).y, limbs: limbsOf(room, label) };
        // the last picture before the landing is the standing one
        for (room.frame(); room.strokes().length > 0; room.frame()) {
          const limbs = limbsOf(room, label);
          expect(Math.abs(limbs.shadow.y - floor), `${label}: the shadow stays on the floor`).toBeLessThan(0.02 * bodyOf(room).displayHeight);
          if (bodyOf(room).y < top.y) {
            top = { y: bodyOf(room).y, limbs };
          }
        }

        const [rightOfWindow, leftOfWindow] = top.limbs.feet;
        for (const { x, y } of top.limbs.feet) {
          expect(y, `${label}: a bent leg is shorter`).toBeLessThan(SOLES - 5);
          expect(Math.abs(x - MIDDLE), `${label}: a foot is under the body`).toBeLessThan(100);
        }
        expect(rightOfWindow.x - leftOfWindow.x, `${label}: the feet are apart`).toBeGreaterThan(30);
        for (const { x, y } of top.limbs.hands) {
          expect(y, `${label}: a hand is over the shoulders`).toBeLessThan(SHOULDERS);
          expect(Math.abs(x - MIDDLE), `${label}: a hand is beside the body`).toBeLessThan(130);
        }
      }
    }
  });

  it('moves its legs without a snap into a jump of a walk and out of it, over its shadow on the floor (AC3)', () => {
    for (const [gender, age] of [
      ['boy', YOUNGEST_AGE],
      ['boy', ADULT_AGE],
      ['girl', OLDEST_AGE],
    ] as const) {
      // at different moments of a step
      for (let walkedMs = 60; walkedMs <= 600; walkedMs += 60) {
        const label = `${gender} of ${age}, jump after ${walkedMs} ms`;
        const room = openRoom(gender, age);
        const floor = floorLine(room);
        room.press('right');
        for (let passed = 0; passed < walkedMs; passed += FINE_FRAME_MS) {
          room.frame(FINE_FRAME_MS);
        }
        expectMovingFigure(room, gender, 'side', label);
        let before = limbsOf(room, label).feet;
        let largest = 0;
        let shadowMove = 0;
        let lowestSole = 0;
        room.press('up');
        for (let passed = 0; passed < JUMP_AND_LANDING_MS; passed += FINE_FRAME_MS) {
          room.frame(FINE_FRAME_MS);
          const { feet, shadow, soles } = limbsOf(room, label);
          largest = Math.max(largest, footMove(before, feet));
          before = feet;
          shadowMove = Math.max(shadowMove, Math.abs(shadow.y - floor));
          lowestSole = Math.max(lowestSole, ...soles.map(({ y }) => y));
        }

        expect(shadowMove, `${label}: the shadow stays on the floor`).toBeLessThan(0.02 * bodyOf(room).displayHeight);
        expect(lowestSole, `${label}: no foot under the floor`).toBeLessThan(floor + TOLERANCE);
        expect(largest, `${label}: the largest move of a foot in one frame`).toBeLessThan(4);
      }
    }
  });
});
