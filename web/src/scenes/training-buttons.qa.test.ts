import { describe, expect, it, vi } from 'vitest';

import { BED, BED_BOY, BED_GIRL, BEDSIDE_TABLE, DOOR, EMBLEM, ROOM_FLOOR, ROOM_WALLPAPER, ROOM_WALLPAPER_BLUE, TOILET_DOOR } from '../assets';
import type { Character } from '../character';
import { isSchoolGoal, type RecordedText, recordSceneText } from '../qa/school98/legacy-goal';
import { nativeHud } from '../qa/school98/native-hud';
import { type ButtonName, buttonLayout, type ButtonPlace, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
const ROOM_HEIGHT = 600;
const BED_RIGHT = 735;
const PERSON_FLOOR_LINE = 580;
// in the 400x400 frame of a person the drawing is 240 wide
const DRAWN_WIDTH_SHARE = 240 / 400;
// the face of a person turned to its side moves 16 of the 400 aside
const FACE_SHIFT_SHARE = 16 / 400;
const TOLERANCE = 0.5;

const ROOM_KEYS: ReadonlySet<string> = new Set(
  [ROOM_WALLPAPER, ROOM_WALLPAPER_BLUE, ROOM_FLOOR, BEDSIDE_TABLE, BED, BED_BOY, BED_GIRL, EMBLEM, DOOR, TOILET_DOOR].map(({ key }) => key),
);

const YOUNGEST_AGE = 3;
const ADULT_AGE = 30;
const FRAME_MS = 16;
const SHORT_MS = 500;
// longer than any jump
const JUMP_MS = 3_000;
// longer than a walk through the widest window
const LONG_WALK_MS = 60_000;
// longer than a grown-up's walk from edge to edge of the wide window
const WIDE_WALK_MS = 10_000;

type WindowSize = { readonly width: number; readonly height: number };

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const LANDSCAPE_DESKTOP: WindowSize = { width: 1280, height: 720 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };
const VERY_TALL: WindowSize = { width: 320, height: 2160 };
// with free space on both sides of the person
const WIDE: WindowSize = { width: 2400, height: 800 };
const EVERY_WINDOW = [IPAD_LANDSCAPE, IPAD_PORTRAIT, LANDSCAPE_DESKTOP, VERY_WIDE, VERY_TALL, WIDE];

const BUTTONS: readonly ButtonName[] = ['left', 'right', 'up'];
const SETTINGS_BUTTONS = 2;
// the hands of the bedside table, the bed and the two doors
const HAND_BUTTONS = 4;
const WALKS = [
  { name: 'left', sign: -1 },
  { name: 'right', sign: 1 },
] as const;

type Handler = (...args: unknown[]) => void;
type Listener = { readonly event: string; readonly handler: Handler; readonly context: unknown };
type Finger = { readonly id: number; readonly pointerId: number };
type PointerEvent = 'pointerdown' | 'pointerup' | 'pointerout';

type Shown = {
  readonly kind: 'image' | 'circle' | 'triangle';
  // of a picture
  readonly key: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
  displayWidth: number;
  displayHeight: number;
  interactive: boolean;
  readonly listeners: Listener[];
};

type Person = { readonly left: number; readonly right: number; readonly feet: number };

type Room = {
  // back to front
  readonly shown: readonly Shown[];
  readonly otherCalls: readonly string[];
  readonly texts: readonly RecordedText[];
  readonly window: () => WindowSize;
  readonly person: () => Person;
  readonly fire: (name: ButtonName, event: PointerEvent, finger: Finger) => void;
  readonly frame: (ms: number) => void;
  readonly run: (ms: number) => void;
  readonly resize: (size: WindowSize) => void;
};

const FIRST_FINGER: Finger = { id: 1, pointerId: 11 };
const SECOND_FINGER: Finger = { id: 2, pointerId: 12 };

function player(age: number): Character {
  return { gender: 'girl', name: 'Nika', age, belt: 'white', floor: 1, kimono: 'white', pet: 'none' };
}

function recorder(path: string, calls: string[]): unknown {
  return new Proxy(() => undefined, {
    get: (_target, property) => (property === 'then' ? undefined : recorder(`${path}.${String(property)}`, calls)),
    apply: () => {
      calls.push(path);
      return recorder(`${path}()`, calls);
    },
  });
}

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
      setOrigin: (originX = 0.5, originY = originX) => Object.assign(shown, { originX, originY }) && self,
      setPosition: (x = 0, y = x) => Object.assign(shown, { x, y }) && self,
      setX: (x: number) => Object.assign(shown, { x }) && self,
      setY: (y: number) => Object.assign(shown, { y }) && self,
      setDisplaySize: (displayWidth: number, displayHeight: number) => Object.assign(shown, { displayWidth, displayHeight }) && self,
      setScale: (x: number, y = x) => Object.assign(shown, { displayWidth: x * ownWidth, displayHeight: y * ownHeight }) && self,
      setRadius: (radius: number) => Object.assign(shown, { displayWidth: 2 * radius, displayHeight: 2 * radius }) && self,
      setInteractive: () => Object.assign(shown, { interactive: true }) && self,
      on: (event: string, handler: Handler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
    }),
  );
  return self;
}

function drawnBox(image: Shown): { left: number; top: number; width: number; height: number } {
  return {
    left: image.x - image.originX * image.displayWidth,
    top: image.y - image.originY * image.displayHeight,
    width: image.displayWidth,
    height: image.displayHeight,
  };
}

function near(actual: number, expected: number): boolean {
  return Math.abs(actual - expected) <= TOLERANCE;
}

function isButtonAt(shown: Shown, place: ButtonPlace): boolean {
  return (
    shown.kind === 'circle' &&
    shown.interactive &&
    near(shown.x, place.x) &&
    near(shown.y, place.y) &&
    near(shown.displayWidth, 2 * place.radius) &&
    near(shown.displayHeight, 2 * place.radius)
  );
}

function isRoomPicture({ kind, key }: Shown): boolean {
  return kind === 'image' && ROOM_KEYS.has(key);
}

function buttonsOf(room: Room): readonly Shown[] {
  return room.shown.filter(({ kind, interactive }) => kind === 'circle' && interactive);
}

// Phaser keeps one object of a screen for the whole game and opens it again and again
function trainingScreen(): (character: Character, size: WindowSize) => Room {
  const scene = new TrainingScene();

  return (character, size) => {
    const shown: Shown[] = [];
    const otherCalls: string[] = [];
    const texts: RecordedText[] = [];
    const resizeListeners: Listener[] = [];
    let now = 1_000;

    const draw = (kind: Shown['kind'], x: number, y: number, width: number, height: number, key = ''): object => {
      const item: Shown = {
        kind,
        key,
        x,
        y,
        originX: 0.5,
        originY: 0.5,
        displayWidth: width,
        displayHeight: height,
        interactive: false,
        listeners: [],
      };
      shown.push(item);
      return gameObject(item, width, height);
    };
    const add = {
      text: (_x: number, _y: number, text: string | number) => recordSceneText({ calls: otherCalls, texts, text }),
      image: (x: number, y: number, key: string) => draw('image', x, y, 0, 0, key),
      circle: (x = 0, y = 0, radius = 128) => draw('circle', x, y, 2 * radius, 2 * radius),
      triangle: (x = 0, y = 0) => draw('triangle', x, y, 1, 1),
    };
    const scale = withFallback({
      width: size.width,
      height: size.height,
      on: (event: string, handler: Handler, context?: unknown) => {
        if (event === 'resize') {
          resizeListeners.push({ event, handler, context });
        }
      },
    });
    Object.assign(scene, {
      scale,
      events: withFallback({}),
      add: new Proxy(add, {
        get: (target, property) => (property in target ? Reflect.get(target, property) : recorder(`add.${String(property)}`, otherCalls)),
      }),
      make: recorder('make', otherCalls),
      scene: recorder('scene', otherCalls),
      load: withFallback({}),
      input: withFallback({}),
      registry: { get: (key: string) => (key === CHARACTER_KEY ? character : undefined), has: (key: string) => key === CHARACTER_KEY },
    });
    const hud = nativeHud(scene);
    Object.assign(scene, { scene: hud.plugin });
    scene.preload();
    scene.create();

    const frame = (ms: number): void => {
      now += ms;
      scene.update(now, ms);
      hud.update();
    };

    return {
      shown,
      otherCalls,
      texts,
      window: () => ({ width: scale.width, height: scale.height }),
      person: () => {
        const [body, ...rest] = shown.filter((item) => item.kind === 'image' && !isRoomPicture(item));
        expect(body, 'the person in the room').toBeDefined();
        if (body === undefined) {
          throw new Error('no person');
        }
        const box = drawnBox(body);
        for (const image of rest) {
          const { left, ...place } = drawnBox(image);
          expect({ ...place, left: box.left }, 'every picture of the person in one place').toEqual(box);
          expect(Math.abs(left - box.left), 'a face beside its head').toBeLessThanOrEqual(FACE_SHIFT_SHARE * box.width + TOLERANCE);
        }
        const side = (box.width * (1 - DRAWN_WIDTH_SHARE)) / 2;
        return { left: box.left + side, right: box.left + box.width - side, feet: box.top + box.height };
      },
      fire: (name, event, finger) => {
        const place = buttonLayout(scale.width, scale.height)[name];
        const button = shown.find((item) => isButtonAt(item, place));
        expect(button, `a round button "${name}" at its place`).toBeDefined();
        for (const { event: own, handler, context } of button?.listeners ?? []) {
          if (own === event) {
            handler.call(context, finger, 0, 0, { stopPropagation: () => undefined });
          }
        }
      },
      frame,
      run: (ms) => {
        for (let passed = 0; passed < ms; passed += FRAME_MS) {
          frame(FRAME_MS);
        }
      },
      resize: ({ width, height }) => {
        Object.assign(scale, { width, height });
        for (const { handler, context } of resizeListeners) {
          handler.call(context, { width, height });
        }
      },
    };
  };
}

function openRoom(size: WindowSize, age: number = ADULT_AGE): Room {
  return trainingScreen()(player(age), size);
}

function press(room: Room, name: ButtonName, finger: Finger = FIRST_FINGER): void {
  room.fire(name, 'pointerdown', finger);
}

// Phaser reports the end of a touch to the button as "up" and then as "out"
function lift(room: Room, name: ButtonName, finger: Finger = FIRST_FINGER): void {
  room.fire(name, 'pointerup', finger);
  room.fire(name, 'pointerout', finger);
}

// how far the person is right of where it was
function moved(room: Room, from: Person): number {
  return room.person().left - from.left;
}

function raised(room: Room, from: Person): number {
  return from.feet - room.person().feet;
}

function heights(room: Room, ms: number): readonly number[] {
  const start = room.person();
  return Array.from({ length: Math.ceil(ms / FRAME_MS) }, () => {
    room.frame(FRAME_MS);
    return Math.round(raised(room, start) * 1_000) / 1_000;
  });
}

function expectInWindow(room: Room, label: string): void {
  const { width, height } = room.window();
  const { left, right, feet } = room.person();
  expect(left, `${label} in ${width}x${height}: left edge`).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(right, `${label} in ${width}x${height}: right edge`).toBeLessThanOrEqual(width + TOLERANCE);
  expect(feet, `${label} in ${width}x${height}: feet`).toBeLessThanOrEqual(height + TOLERANCE);
}

function expectPlacesInCorners({ width, height }: WindowSize): void {
  const { left, right, up } = buttonLayout(width, height);
  const label = `${width}x${height}`;
  for (const [name, { x, y, radius }] of Object.entries({ left, right, up })) {
    expect(radius, `${label}: size of "${name}"`).toBeGreaterThan(0);
    expect(x - radius, `${label}: left side of "${name}"`).toBeGreaterThanOrEqual(0);
    expect(x + radius, `${label}: right side of "${name}"`).toBeLessThanOrEqual(width);
    expect(y - radius, `${label}: "${name}" is in the lower half`).toBeGreaterThanOrEqual(height / 2);
    expect(y + radius, `${label}: bottom of "${name}"`).toBeLessThanOrEqual(height);
  }
  expect(left.x + left.radius, `${label}: "left" is apart from "right"`).toBeLessThan(right.x - right.radius);
  expect(right.x + right.radius, `${label}: "right" is in the left half`).toBeLessThan(width / 2);
  expect(up.x - up.radius, `${label}: "up" is in the right half`).toBeGreaterThan(width / 2);
}

function expectButtonsShown(room: Room): void {
  const { width, height } = room.window();
  const layout = buttonLayout(width, height);
  const label = `${width}x${height}`;
  const lastPicture = room.shown.map(({ kind }) => kind).lastIndexOf('image');

  expect(buttonsOf(room), `${label}: buttons`).toHaveLength(BUTTONS.length + SETTINGS_BUTTONS + HAND_BUTTONS);
  for (const name of ['settings', 'gameSettings'] as const) {
    expect(room.shown.filter((item) => isButtonAt(item, layout[name])), `${label}: ${name}`).toHaveLength(1);
  }
  for (const name of BUTTONS) {
    const { x, y, radius } = layout[name];
    const circle = room.shown.findIndex((item) => isButtonAt(item, layout[name]));
    const arrow = room.shown.findIndex((item) => item.kind === 'triangle' && Math.hypot(item.x - x, item.y - y) < radius);

    expect(circle, `${label}: "${name}" in front of the room and the person`).toBeGreaterThan(lastPicture);
    expect(arrow, `${label}: arrow in front of "${name}"`).toBeGreaterThan(circle);
    expect(room.shown[arrow]?.interactive, `${label}: the arrow of "${name}" takes no taps from it`).toBe(false);
  }
}

describe('the buttons of the training room', () => {
  it('are three round arrow buttons in front of the room, in the two bottom corners (AC1)', () => {
    expectPlacesInCorners(IPAD_LANDSCAPE);
    expectButtonsShown(openRoom(IPAD_LANDSCAPE));
  });

  it('are whole and apart in their corners in every window shape (AC1)', () => {
    for (const size of EVERY_WINDOW) {
      expectPlacesInCorners(size);
      expectButtonsShown(openRoom(size));
    }
  });

  it('go to their corners after each of several resizes (AC1)', () => {
    const room = openRoom(IPAD_LANDSCAPE);

    for (const size of [IPAD_PORTRAIT, VERY_WIDE, VERY_TALL, IPAD_LANDSCAPE]) {
      room.resize(size);

      expectButtonsShown(room);
    }
  });

  it('make the person jump once and land on the same floor line (AC2)', () => {
    const room = openRoom(IPAD_LANDSCAPE);
    const start = room.person();

    press(room, 'up');
    lift(room, 'up');
    const trace = heights(room, JUMP_MS);

    expect(Math.max(...trace), 'top of the jump').toBeGreaterThan(1);
    expect(Math.min(...trace), 'never under the floor line').toBeGreaterThanOrEqual(-TOLERANCE);
    expect(raised(room, start), 'height at the end').toBeCloseTo(0, 3);
    expect(moved(room, start), 'a jump goes straight up').toBeCloseTo(0, 3);
  });

  it('add no second jump for a press in the air (AC2)', () => {
    const single = openRoom(IPAD_LANDSCAPE);
    press(single, 'up');
    lift(single, 'up');
    const expected = heights(single, JUMP_MS);
    const room = openRoom(IPAD_LANDSCAPE);
    const start = room.person();

    press(room, 'up');
    lift(room, 'up');
    const before = heights(room, 160);
    expect(raised(room, start), 'in the air').toBeGreaterThan(1);
    const pressedAt = raised(room, start);
    press(room, 'up');
    lift(room, 'up');
    const after = heights(room, JUMP_MS).map((height) => height + pressedAt);

    [...before, ...after].slice(0, expected.length).forEach((height, index) => {
      expect(height, `height in frame ${index}`).toBeCloseTo(expected[index] ?? Number.NaN, 2);
    });
  });

  it('make one jump while "up" is held, and the next one after a new press (AC2)', () => {
    const room = openRoom(IPAD_LANDSCAPE);

    press(room, 'up');
    const first = heights(room, JUMP_MS);
    const rest = heights(room, JUMP_MS);
    lift(room, 'up');
    press(room, 'up');
    const next = heights(room, JUMP_MS);

    expect(Math.max(...first), 'first jump').toBeGreaterThan(1);
    expect(Math.max(...rest), 'no jump while the button stays held').toBeCloseTo(0, 3);
    expect(Math.max(...next), 'jump of the new press').toBeCloseTo(Math.max(...first), 2);
  });

  it('land the person on the floor line also when one frame takes 5 seconds (AC2)', () => {
    const room = openRoom(IPAD_LANDSCAPE);
    const start = room.person();

    press(room, 'up');
    room.run(160);
    expect(raised(room, start), 'in the air').toBeGreaterThan(1);
    room.frame(5_000);

    expect(raised(room, start), 'height after the slow frame').toBeCloseTo(0, 3);
  });

  for (const { name, sign } of WALKS) {
    const ac = name === 'right' ? 'AC3' : 'AC4';

    it(`walk the person ${name} while "${name}" is held, until the finger lifts (${ac})`, () => {
      const room = openRoom(WIDE);
      const start = room.person();

      press(room, name);
      room.run(SHORT_MS);
      const early = sign * moved(room, start);
      room.run(SHORT_MS);
      const late = sign * moved(room, start);
      room.fire(name, 'pointerup', FIRST_FINGER);
      room.run(SHORT_MS);
      const stopped = room.person();
      room.run(SHORT_MS);

      expect(early, `way to the ${name}`).toBeGreaterThan(1);
      expect(late, `it goes on to the ${name}`).toBeGreaterThan(early + 1);
      expect(sign * (stopped.left - start.left), 'it stops at once').toBeLessThan(late + early / 2);
      expect(moved(room, stopped), 'it stays').toBeCloseTo(0, 3);
      expect(raised(room, start), 'it stands on its floor line').toBeCloseTo(0, 3);
    });

    it(`stop the walk ${name} when the finger leaves "${name}", and walk again on a new press (${ac})`, () => {
      const room = openRoom(WIDE);
      press(room, name);
      room.run(SHORT_MS);
      room.fire(name, 'pointerout', FIRST_FINGER);
      room.run(SHORT_MS);
      const stopped = room.person();
      room.run(SHORT_MS);

      expect(moved(room, stopped), 'it stays').toBeCloseTo(0, 3);
      press(room, name);
      room.run(SHORT_MS);

      expect(sign * moved(room, stopped), `it walks ${name} again`).toBeGreaterThan(1);
    });

    it(`keep the walk ${name} until the last of two fingers leaves "${name}" (${ac})`, () => {
      const room = openRoom(WIDE);
      press(room, name, FIRST_FINGER);
      press(room, name, SECOND_FINGER);
      room.run(SHORT_MS);
      lift(room, name, FIRST_FINGER);
      const before = room.person();
      room.run(SHORT_MS);

      expect(sign * moved(room, before), 'it walks on').toBeGreaterThan(1);
      lift(room, name, SECOND_FINGER);
      room.run(SHORT_MS);
      const stopped = room.person();
      room.run(SHORT_MS);

      expect(moved(room, stopped), 'it stays').toBeCloseTo(0, 3);
    });
  }

  it('stop the person whole at both edges of the window (AC5)', () => {
    const room = openRoom(WIDE);

    press(room, 'right');
    room.run(WIDE_WALK_MS);
    expect(Math.abs(room.person().right - WIDE.width), 'right edge of the person against the window').toBeLessThanOrEqual(TOLERANCE);
    lift(room, 'right');

    press(room, 'left');
    room.run(WIDE_WALK_MS);
    expect(Math.abs(room.person().left), 'left edge of the person against the window').toBeLessThanOrEqual(TOLERANCE);
  });

  it('stop a child and a grown-up at the edges in every window shape, also in one slow frame (AC5)', () => {
    for (const size of EVERY_WINDOW) {
      for (const age of [YOUNGEST_AGE, ADULT_AGE]) {
        const room = openRoom(size, age);

        for (const { name } of WALKS) {
          press(room, name);
          room.frame(FRAME_MS);
          room.frame(LONG_WALK_MS);
          const { left, right } = room.person();

          expectInWindow(room, `${name} at age ${age}`);
          expect(Math.abs(name === 'left' ? left : size.width - right), `${name} edge at age ${age} in ${size.width}x${size.height}`).toBeLessThanOrEqual(
            TOLERANCE,
          );
          lift(room, name);
        }
      }
    }
  });

  it('turn the person back from the edge at once after a long walk against it (AC5)', () => {
    const room = openRoom(WIDE);
    press(room, 'right');
    room.run(WIDE_WALK_MS);
    lift(room, 'right');
    const edge = room.person();

    press(room, 'left');
    room.run(SHORT_MS);

    expect(moved(room, edge), 'way from the right edge').toBeLessThan(-1);
  });

  it('keep the person whole on the floor line when the window changes after a walk (AC5)', () => {
    for (const { name } of WALKS) {
      const room = openRoom(WIDE);
      press(room, name);
      room.run(WIDE_WALK_MS);
      lift(room, name);

      for (const size of [IPAD_PORTRAIT, VERY_TALL, VERY_WIDE, IPAD_LANDSCAPE]) {
        room.resize(size);
        room.frame(FRAME_MS);

        expectInWindow(room, `after a walk ${name}`);
        expect(room.person().feet, `floor line in ${size.width}x${size.height}`).toBeCloseTo((size.height * PERSON_FLOOR_LINE) / ROOM_HEIGHT, 1);
      }
    }
  });

  it('let the person jump during a walk with a second finger (AC6)', () => {
    const room = openRoom(WIDE);
    press(room, 'left', FIRST_FINGER);
    room.run(SHORT_MS);
    const before = room.person();

    press(room, 'up', SECOND_FINGER);
    room.run(160);
    const jumpHeight = raised(room, before);
    const wayInAir = moved(room, before);
    lift(room, 'up', SECOND_FINGER);
    const afterJumpPress = room.person();
    room.run(SHORT_MS);

    const alone = openRoom(WIDE);
    const aloneStart = alone.person();
    press(alone, 'left');
    const bob = Math.max(...heights(alone, JUMP_MS));
    expect(moved(alone, aloneStart), 'a walk without a jump').toBeLessThan(-1);
    expect(jumpHeight, 'higher than a walk alone').toBeGreaterThan(bob + 1);
    expect(wayInAir, 'it walks in the air').toBeLessThan(-1);
    expect(moved(room, afterJumpPress), 'it walks on after the second finger lifts').toBeLessThan(-1);
  });

  it('keep the person standing while left and right are both held, and walk on when one of them lifts (AC6)', () => {
    for (const { name, sign } of WALKS) {
      const other: ButtonName = name === 'left' ? 'right' : 'left';
      const room = openRoom(WIDE);
      const start = room.person();

      press(room, name, FIRST_FINGER);
      press(room, other, SECOND_FINGER);
      room.run(SHORT_MS);
      expect(moved(room, start), 'both held').toBeCloseTo(0, 3);

      lift(room, other, SECOND_FINGER);
      room.run(SHORT_MS);
      expect(sign * moved(room, start), `only "${name}" held`).toBeGreaterThan(1);
    }
  });

  it('change nothing in the room, show no text and open no other screen when they are pressed (AC7)', () => {
    const room = openRoom(WIDE);
    const furniture = (): unknown[] => room.shown.filter(isRoomPicture).map(drawnBox);
    const start = room.person();
    const before = furniture();
    const beforeCalls = room.otherCalls.length;
    const beforeText = room.texts.map((text) => ({ ...text }));
    const beforeTexts = room.texts.filter(({ text, visible }) => visible && !isSchoolGoal(text)).map(({ text }) => text);
    expect(beforeTexts, 'only the inventory caption may label the room beside its school HUD').toEqual(['ინვენტარი · ცარიელი']);
    expect(room.texts.filter(({ interactive }) => interactive), 'the goal takes no taps').toEqual([]);

    room.run(SHORT_MS);
    expect(room.person(), 'nobody moves before a press').toEqual(start);
    for (const name of BUTTONS) {
      press(room, name);
      room.run(SHORT_MS);
      lift(room, name);
    }
    room.run(JUMP_MS);

    expect(furniture(), 'the room pictures').toEqual(before);
    expect(room.texts, 'movement buttons do not add or change labels').toEqual(beforeText);
    expect(
      room.otherCalls.slice(beforeCalls).filter((call) => /^(add|make)\.(text|bitmapText|dom)$|^scene\.(start|launch|switch|run|restart)/.test(call)),
      'extra texts or other screens after movement',
    ).toEqual([]);
    expect(room.texts.filter(({ text, visible }) => visible && !isSchoolGoal(text)).map(({ text }) => text), 'movement adds no text').toEqual(beforeTexts);
    expect(room.otherCalls.slice(beforeCalls).filter((call) => call === 'add.text'), 'movement buttons create no text').toEqual([]);
  });

  it('find the person at its first place and at rest when the screen opens again (AC7)', () => {
    const open = trainingScreen();
    const first = open(player(ADULT_AGE), WIDE);
    press(first, 'left');
    press(first, 'up', SECOND_FINGER);
    first.run(160);

    const again = open(player(ADULT_AGE), WIDE);
    const start = again.person();
    again.run(SHORT_MS);

    expect(start.left, 'right of the bed').toBeCloseTo((BED_RIGHT * WIDE.height) / ROOM_HEIGHT, 3);
    expect(start.feet, 'on the floor line').toBeCloseTo((WIDE.height * PERSON_FLOOR_LINE) / ROOM_HEIGHT, 3);
    expect(again.person(), 'at rest').toEqual(start);
    press(again, 'left');
    again.run(SHORT_MS);
    expect(moved(again, start), 'it walks on a new press').toBeLessThan(-1);
  });
});
