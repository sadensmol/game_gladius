import { describe, expect, it, vi } from 'vitest';

import { CHARACTER_REGISTRY_KEY, type Character } from '../character';
import { nativeHud } from '../qa/school98/native-hud';
import { type ButtonName, buttonLayout, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const BLACK = 0x000000;
const TOLERANCE = 0.5;
// of the button's diameter
const SMALLEST_ARROW_SHARE = 0.25;

type WindowSize = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };
const VERY_TALL: WindowSize = { width: 320, height: 2160 };

const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 1, kimono: 'white', pet: 'none' };

// on the screen y grows downwards
const DIRECTIONS: Readonly<Record<ButtonName, Point>> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
};

type Triangle = {
  readonly points: readonly Point[];
  x: number;
  y: number;
  originX: number;
  originY: number;
  scaleX: number;
  scaleY: number;
  degrees: number;
  fill: number | undefined;
};

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function extent(values: readonly number[]): number {
  return Math.max(...values) - Math.min(...values);
}

// as Phaser draws it: the corners move by the origin, which is the middle of the own size, then scale, then turn clockwise
function cornersOnScreen({ points, x, y, originX, originY, scaleX, scaleY, degrees }: Triangle): readonly Point[] {
  const width = extent(points.map((point) => point.x));
  const height = extent(points.map((point) => point.y));
  const turn = (degrees * Math.PI) / 180;
  return points.map((point) => {
    const ownX = (point.x - originX * width) * scaleX;
    const ownY = (point.y - originY * height) * scaleY;
    return { x: x + ownX * Math.cos(turn) - ownY * Math.sin(turn), y: y + ownX * Math.sin(turn) + ownY * Math.cos(turn) };
  });
}

function openRoom(size: WindowSize) {
  const triangles: Triangle[] = [];
  const resizeHandlers: ((size: WindowSize) => void)[] = [];
  const scene = new TrainingScene();

  const addTriangle = (
    x = 0,
    y = 0,
    x1 = 0,
    y1 = 128,
    x2 = 64,
    y2 = 0,
    x3 = 128,
    y3 = 128,
    fill?: number,
  ): object => {
    const points = [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
      { x: x3, y: y3 },
    ];
    const shown: Triangle = { points, x, y, originX: 0.5, originY: 0.5, scaleX: 1, scaleY: 1, degrees: 0, fill };
    triangles.push(shown);
    const self: object = withFallback({
      setPosition: (newX = 0, newY = newX) => Object.assign(shown, { x: newX, y: newY }) && self,
      setOrigin: (originX = 0.5, originY = originX) => Object.assign(shown, { originX, originY }) && self,
      setScale: (scaleX = 1, scaleY = scaleX) => Object.assign(shown, { scaleX, scaleY }) && self,
      setAngle: (degrees = 0) => Object.assign(shown, { degrees }) && self,
      setRotation: (radians = 0) => Object.assign(shown, { degrees: (radians * 180) / Math.PI }) && self,
      setFillStyle: (color?: number) => Object.assign(shown, { fill: color }) && self,
    });
    return self;
  };
  const scale = withFallback({
    width: size.width,
    height: size.height,
    on: (event: string, handler: (size: WindowSize) => void) => {
      if (event === 'resize') {
        resizeHandlers.push(handler);
      }
    },
  });
  Object.assign(scene, {
    scale,
    events: withFallback({}),
    add: withFallback({ triangle: addTriangle }),
    load: withFallback({}),
    registry: { get: (key: string) => key === CHARACTER_REGISTRY_KEY ? PLAYER : undefined, has: (key: string) => key === CHARACTER_REGISTRY_KEY },
  });
  Object.assign(scene, { scene: nativeHud(scene).plugin });
  scene.preload();
  scene.create();

  return {
    triangles,
    resize: ({ width, height }: WindowSize): void => {
      Object.assign(scale, { width, height });
      for (const handler of resizeHandlers) {
        handler({ width, height });
      }
    },
  };
}

function expectArrows(triangles: readonly Triangle[], { width, height }: WindowSize): void {
  for (const name of ['left', 'right', 'up'] as const) {
    const label = `"${name}" in ${width}x${height}`;
    const { x, y, radius } = buttonLayout(width, height)[name];
    const onButton = triangles.filter((triangle) => Math.hypot(triangle.x - x, triangle.y - y) < radius);
    expect(onButton, `${label}: one arrow`).toHaveLength(1);
    const [arrow] = onButton;
    if (arrow === undefined) {
      throw new Error(`${label}: no arrow`);
    }
    const corners = cornersOnScreen(arrow);
    const direction = DIRECTIONS[name];
    const ahead = (corner: Point): number => corner.x * direction.x + corner.y * direction.y;
    const aside = (corner: Point): number => corner.x * direction.y - corner.y * direction.x;

    expect(arrow.fill, `${label}: black arrow`).toBe(BLACK);
    for (const corner of corners) {
      expect(Math.hypot(corner.x - x, corner.y - y), `${label}: arrow inside the button`).toBeLessThanOrEqual(radius);
    }
    expect(extent(corners.map(ahead)), `${label}: length of the arrow`).toBeGreaterThan(SMALLEST_ARROW_SHARE * 2 * radius);
    expect(extent(corners.map(aside)), `${label}: width of the arrow`).toBeGreaterThan(SMALLEST_ARROW_SHARE * 2 * radius);

    // the tip leads, and the two other corners are level behind it, one on each side
    const [tip, ...back] = [...corners].sort((a, b) => ahead(b) - ahead(a));
    expect(extent(back.map(ahead)), `${label}: the arrow points ${name}`).toBeLessThanOrEqual(TOLERANCE);
    const middle = back.reduce((sum, corner) => sum + aside(corner), 0) / back.length;
    expect(Math.abs((tip === undefined ? Number.NaN : aside(tip)) - middle), `${label}: straight arrow`).toBeLessThanOrEqual(TOLERANCE);
  }
}

describe('the arrows on the buttons of the training room', () => {
  it('are black, fill a good part of their buttons and point left, right and up in every window shape and after a resize (AC1)', () => {
    for (const size of [IPAD_LANDSCAPE, IPAD_PORTRAIT, VERY_WIDE, VERY_TALL]) {
      const room = openRoom(size);

      expectArrows(room.triangles, size);
      for (const next of [IPAD_PORTRAIT, VERY_WIDE, VERY_TALL, IPAD_LANDSCAPE]) {
        room.resize(next);

        expectArrows(room.triangles, next);
      }
    }
  });
});
