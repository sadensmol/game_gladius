import { describe, expect, it, vi } from 'vitest';

import type { Character, Gender } from '../character';
import { type ButtonName, buttonLayout, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const ROOM_PICTURES = 5;
const FRAME_MS = 16;
const WALK_MS = 480;
// longer than any jump
const JUMP_MS = 3_000;
// with free space on both sides of the person
const WINDOW = { width: 2400, height: 800 };
const GENDERS: readonly Gender[] = ['girl', 'boy'];

type Handler = (...args: unknown[]) => void;
type Shown = { x: number; y: number; readonly listeners: { readonly event: string; readonly handler: Handler }[] };

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function openRoom(gender: Gender, age: number) {
  const character: Character = { gender, name: 'Nika', age, belt: 'white', floor: 1, kimono: 'white', pet: 'none' };
  const images: Shown[] = [];
  const circles: Shown[] = [];
  const scene = new TrainingScene();
  let now = 1_000;

  const draw = (list: Shown[]): object => {
    const shown: Shown = { x: 0, y: 0, listeners: [] };
    list.push(shown);
    const self: object = withFallback(
      Object.assign(shown, {
        setPosition: (x = 0, y = x) => Object.assign(shown, { x, y }) && self,
        setX: (x: number) => Object.assign(shown, { x }) && self,
        setY: (y: number) => Object.assign(shown, { y }) && self,
        on: (event: string, handler: Handler) => shown.listeners.push({ event, handler }) && self,
      }),
    );
    return self;
  };
  Object.assign(scene, {
    scale: withFallback({ ...WINDOW }),
    events: withFallback({}),
    add: withFallback({ image: () => draw(images), circle: () => draw(circles), graphics: () => withFallback({}) }),
    load: withFallback({}),
    registry: { get: () => character, has: () => true },
  });
  scene.preload();
  scene.create();

  return {
    body: (): { x: number; y: number } => {
      const body = images[ROOM_PICTURES];
      expect(body, 'the person in the room').toBeDefined();
      return { x: body?.x ?? Number.NaN, y: body?.y ?? Number.NaN };
    },
    press: (name: ButtonName): void => {
      const place = buttonLayout(WINDOW.width, WINDOW.height)[name];
      const button = circles.find(({ x, y }) => Math.hypot(x - place.x, y - place.y) < 1);
      expect(button, `a round button "${name}" at its place`).toBeDefined();
      for (const { event, handler } of button?.listeners ?? []) {
        if (event === 'pointerdown') {
          handler({ id: 1, pointerId: 11 });
        }
      }
    },
    frame: (): void => {
      now += FRAME_MS;
      scene.update(now, FRAME_MS);
    },
  };
}

// window pixels walked in the same time
function walkedWay(gender: Gender, age: number): number {
  const room = openRoom(gender, age);
  const start = room.body().x;
  room.press('left');
  for (let passed = 0; passed < WALK_MS; passed += FRAME_MS) {
    room.frame();
  }
  return start - room.body().x;
}

// window pixels from the floor to the top of the jump
function jumpTop(gender: Gender, age: number): number {
  const room = openRoom(gender, age);
  const start = room.body().y;
  let top = 0;
  room.press('up');
  for (let passed = 0; passed < JUMP_MS; passed += FRAME_MS) {
    room.frame();
    top = Math.max(top, start - room.body().y);
  }
  return top;
}

// one frame may miss the very top of a jump
function expectShare(actual: number, full: number, share: number, label: string): void {
  expect(actual / full, label).toBeCloseTo(share, 1);
}

describe('the player in the training room moves by its age and gender', () => {
  it('walks a longer way at 10 than at 3, the longest from 18 to 40, and at 50 a shorter one than at 3 (AC4)', () => {
    for (const gender of GENDERS) {
      const way = (age: number): number => walkedWay(gender, age);

      expect(way(50), `${gender} of 50 walks`).toBeGreaterThan(0);
      expect(way(3), `${gender} of 3 against 50`).toBeGreaterThan(way(50));
      expect(way(10), `${gender} of 10 against 3`).toBeGreaterThan(way(3));
      expect(way(18), `${gender} of 18 against 10`).toBeGreaterThan(way(10));
      expect(way(40), `${gender} of 40 against 18`).toBeCloseTo(way(18), 3);
      expectShare(way(3), way(18), 0.5, `${gender} of 3, share of the grown-up way`);
      expectShare(way(50), way(18), 0.25, `${gender} of 50, share of the grown-up way`);
    }
  });

  it('walks a longer way as a girl than as a boy of the same age (AC5)', () => {
    for (const age of [3, 10, 30, 50]) {
      const girl = walkedWay('girl', age);
      const boy = walkedWay('boy', age);

      expect(girl, `at ${age}`).toBeGreaterThan(boy);
      expectShare(girl, boy, 1.15, `share of the way of a boy of ${age}`);
    }
  });

  it('jumps by the same age rule, and higher as a boy than as a girl of the same age (AC6)', () => {
    for (const gender of GENDERS) {
      const top = (age: number): number => jumpTop(gender, age);

      expect(top(50), `${gender} of 50 jumps`).toBeGreaterThan(0);
      expect(top(3), `${gender} of 3 against 50`).toBeGreaterThan(top(50));
      expect(top(10), `${gender} of 10 against 3`).toBeGreaterThan(top(3));
      expect(top(18), `${gender} of 18 against 10`).toBeGreaterThan(top(10));
      expect(top(40), `${gender} of 40 against 18`).toBeCloseTo(top(18), 3);
    }
    for (const age of [3, 10, 30, 50]) {
      expectShare(jumpTop('girl', age), jumpTop('boy', age), 0.8, `share of the jump of a boy of ${age}`);
    }
  });
});
