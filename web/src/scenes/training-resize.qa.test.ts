import { describe, expect, it, vi } from 'vitest';

import { BED, BED_BOY, BED_GIRL, BEDSIDE_TABLE, DOOR, EMBLEM, ROOM_FLOOR, ROOM_WALLPAPER, ROOM_WALLPAPER_BLUE, TOILET_DOOR } from '../assets';
import { CHARACTER_REGISTRY_KEY, type Character } from '../character';
import { nativeHud } from '../qa/school98/native-hud';
import { type ButtonName, buttonLayout, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const ROOM_HEIGHT = 600;
const PERSON_FLOOR_LINE = 580;
// in the 400x400 frame of a person the drawing is 240 wide
const DRAWN_WIDTH_SHARE = 240 / 400;
const TOLERANCE = 0.5;
const FRAME_MS = 16;
const FRAMES = 30;

const ROOM_KEYS: ReadonlySet<string> = new Set(
  [ROOM_WALLPAPER, ROOM_WALLPAPER_BLUE, ROOM_FLOOR, BEDSIDE_TABLE, BED, BED_BOY, BED_GIRL, EMBLEM, DOOR, TOILET_DOOR].map(({ key }) => key),
);

type WindowSize = { readonly width: number; readonly height: number };
type Handler = (...args: unknown[]) => void;
type Listener = { readonly event: string; readonly handler: Handler };
type Shown = { readonly key: string; x: number; y: number; displayWidth: number; displayHeight: number; readonly listeners: Listener[] };

// with free space on both sides of the person
const WIDE: WindowSize = { width: 2400, height: 800 };
const EMPTY_WINDOWS: readonly WindowSize[] = [
  { width: WIDE.width, height: 0 },
  { width: 0, height: WIDE.height },
  { width: 0, height: 0 },
];

const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 1, kimono: 'white', pet: 'none' };
const FINGER = { id: 1, pointerId: 11 };

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function openRoom(size: WindowSize) {
  const images: Shown[] = [];
  const circles: Shown[] = [];
  const resizeListeners: Listener[] = [];
  const scene = new TrainingScene();
  let now = 1_000;

  const draw = (list: Shown[], key = ''): object => {
    const shown: Shown = { key, x: 0, y: 0, displayWidth: 0, displayHeight: 0, listeners: [] };
    list.push(shown);
    const self: object = withFallback(
      Object.assign(shown, {
        setPosition: (x = 0, y = x) => Object.assign(shown, { x, y }) && self,
        setDisplaySize: (displayWidth: number, displayHeight: number) => Object.assign(shown, { displayWidth, displayHeight }) && self,
        on: (event: string, handler: Handler) => shown.listeners.push({ event, handler }) && self,
      }),
    );
    return self;
  };
  const scale = withFallback({
    width: size.width,
    height: size.height,
    on: (event: string, handler: Handler) => {
      if (event === 'resize') {
        resizeListeners.push({ event, handler });
      }
    },
  });
  Object.assign(scene, {
    scale,
    events: withFallback({}),
    add: withFallback({ image: (_x: number, _y: number, key: string) => draw(images, key), circle: () => draw(circles) }),
    load: withFallback({}),
    registry: { get: (key: string) => key === CHARACTER_REGISTRY_KEY ? PLAYER : undefined, has: (key: string) => key === CHARACTER_REGISTRY_KEY },
  });
  const hud = nativeHud(scene);
  Object.assign(scene, { scene: hud.plugin });
  scene.preload();
  scene.create();

  return {
    run: (): void => {
      for (let frame = 0; frame < FRAMES; frame += 1) {
        now += FRAME_MS;
        scene.update(now, FRAME_MS);
        hud.update();
      }
    },
    resize: ({ width, height }: WindowSize): void => {
      Object.assign(scale, { width, height });
      for (const { handler } of resizeListeners) {
        handler({ width, height });
      }
    },
    fire: (name: ButtonName, event: 'pointerdown' | 'pointerup'): void => {
      const place = buttonLayout(scale.width, scale.height)[name];
      const button = circles.find(({ x, y }) => Math.abs(x - place.x) <= TOLERANCE && Math.abs(y - place.y) <= TOLERANCE);
      expect(button, `a round button "${name}" at its place`).toBeDefined();
      for (const listener of button?.listeners ?? []) {
        if (listener.event === event) {
          listener.handler(FINGER);
        }
      }
    },
    // the left and right edge of the drawing and the line it stands on; its pictures have their origin in the top left corner
    persons: () =>
      images.filter(({ key }) => !ROOM_KEYS.has(key)).map(({ x, y, displayWidth, displayHeight }) => {
        const side = (displayWidth * (1 - DRAWN_WIDTH_SHARE)) / 2;
        return { left: x + side, right: x + displayWidth - side, feet: y + displayHeight };
      }),
  };
}

describe('the player in the training room after the window had no size', () => {
  it('is back whole on the floor and walks on when the window has its size again (AC5)', () => {
    for (const empty of EMPTY_WINDOWS) {
      const label = `after ${empty.width}x${empty.height}`;
      const room = openRoom(WIDE);
      room.fire('left', 'pointerdown');
      room.run();
      room.fire('left', 'pointerup');

      room.resize(empty);
      room.run();
      room.resize(WIDE);
      room.run();

      const back = room.persons();
      expect(back.length, `${label}: pictures of the person`).toBeGreaterThan(0);
      for (const { left, right, feet } of back) {
        expect(left, `${label}: left edge`).toBeGreaterThanOrEqual(-TOLERANCE);
        expect(right - left, `${label}: width`).toBeGreaterThan(1);
        expect(right, `${label}: right edge`).toBeLessThanOrEqual(WIDE.width + TOLERANCE);
        expect(feet, `${label}: floor line`).toBeCloseTo((WIDE.height * PERSON_FLOOR_LINE) / ROOM_HEIGHT, 1);
      }

      room.fire('right', 'pointerdown');
      room.run();
      expect(room.persons()[0]?.left, `${label}: it walks right`).toBeGreaterThan((back[0]?.left ?? Number.NaN) + 1);
    }
  });
});
