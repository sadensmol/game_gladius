import { afterEach, describe, expect, it, vi } from 'vitest';

import { BOY, GIRL } from '../assets';
import type { Character, Gender } from '../character';
import { nativeHud } from '../qa/school98/native-hud';
import { TEXTS } from '../texts';
import { CharacterSetupScene } from './character-setup';
import { buttonLayout, type RoomName, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class {},
}));

const SETUP = 'character-setup';
const STORAGE_KEY = 'gladius.character';
const BODY_URLS: readonly (string | undefined)[] = [GIRL.url, BOY.url];
const FRAME_MS = 16;
const WALK_MS = 480;
// longer than any jump
const JUMP_MS = 3_000;
// with free space on both sides of the person
const WINDOW = { width: 2400, height: 800 };
const GENDERS: readonly Gender[] = ['girl', 'boy'];
const AGE_MIN = 3;
const AGE_MAX = 50;
// the age picker in the column of the setup screen
const AGE_LINE = { left: 410, width: 270, y: 400 };
const FINGER = { id: 1, isDown: true };

type RoomButtonName = keyof ReturnType<typeof buttonLayout>;
type Handler = (...args: unknown[]) => void;
type Shown = {
  readonly kind: 'image' | 'circle' | 'rectangle' | 'text';
  // the key of a picture, or the words of a text
  readonly label: string;
  x: number;
  y: number;
  readonly width: number;
  readonly height: number;
  readonly listeners: { readonly event: string; readonly handler: Handler }[];
};
type Game = ReturnType<typeof openRoom>;

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// the room of a new game; as in Phaser, one object of a screen serves the whole game, and one screen is open at a time
function openRoom(gender: Gender, age: number, roomName: RoomName = 'bedroom') {
  const character: Character = { gender, name: 'Nika', age, belt: 'white', floor: 1, kimono: 'white', pet: 'none' };
  const registry = new Map<string, unknown>([['character', character]]);
  const training = new TrainingScene();
  const setup = new CharacterSetupScene();
  const urls = new Map<string, string>();
  let shown: Shown[] = [];
  let trainingShown: Shown[] = [];
  let sleeping = false;
  let wakeHandlers: Handler[] = [];
  let updateHud = (): void => undefined;
  let now = 1_000;

  const draw = (kind: Shown['kind'], x = 0, y = 0, width = 0, height = 0, label = ''): object => {
    const item: Shown = { kind, label, x, y, width, height, listeners: [] };
    shown.push(item);
    const self: object = withFallback(
      Object.assign(item, {
        setPosition: (newX = 0, newY = newX) => Object.assign(item, { x: newX, y: newY }) && self,
        setX: (newX: number) => Object.assign(item, { x: newX }) && self,
        setY: (newY: number) => Object.assign(item, { y: newY }) && self,
        destroy: () => { shown = shown.filter((other) => other !== item); },
        on: (event: string, handler: Handler) => item.listeners.push({ event, handler }) && self,
      }),
    );
    return self;
  };
  const open = (key: string, data?: { readonly resumeTraining?: boolean }): void => {
    const scene = key === SETUP ? setup : training;
    shown = [];
    Object.assign(scene, {
      scale: withFallback({ ...WINDOW }),
      events: withFallback({
        on: (event: string, handler: Handler) => { if (event === 'wake') wakeHandlers.push(handler); },
        off: (event: string, handler: Handler) => { if (event === 'wake') wakeHandlers = wakeHandlers.filter((other) => other !== handler); },
      }),
      input: withFallback({}),
      tweens: withFallback({}),
      cameras: { main: { setBackgroundColor: vi.fn().mockReturnThis() } },
      load: withFallback({ svg: (picture: string, url: string) => urls.set(picture, url) }),
      add: {
        image: (x: number, y: number, key: string) => draw('image', x, y, 0, 0, key),
        circle: (x: number, y: number) => draw('circle', x, y),
        rectangle: (x: number, y: number, width: number, height: number) => draw('rectangle', x, y, width, height),
        text: (x: number, y: number, text: string) => draw('text', x, y, 0, 0, text),
        triangle: () => withFallback({}),
        graphics: () => withFallback({}),
        container: () => withFallback({}),
        dom: () => withFallback({}),
      },
      registry,
      scene: {
        start: open,
        sleep: () => { sleeping = true; trainingShown = shown; },
        launch: open,
        wake: () => {
          shown = trainingShown;
          sleeping = false;
          for (const handler of wakeHandlers) handler();
        },
        stop: () => undefined,
      },
    });
    if (scene === training) {
      const hud = nativeHud(training);
      Object.assign(training, { scene: hud.plugin });
      updateHud = hud.update;
    }
    scene.preload();
    if (scene instanceof TrainingScene) scene.create({ room: roomName });
    else scene.create(data);
  };
  open('training');

  const fire = (item: Shown | undefined, event: string, localX = 0): void => {
    for (const { event: own, handler } of [...(item?.listeners ?? [])]) {
      if (own === event) {
        handler(FINGER, localX);
      }
    }
  };
  const fireButton = (name: RoomButtonName, event: string): void => {
    const place = buttonLayout(WINDOW.width, WINDOW.height)[name];
    expect(place, `a place for the button "${name}"`).toBeDefined();
    const button = shown.find(({ kind, x, y }) => kind === 'circle' && Math.hypot(x - place.x, y - place.y) < 1);
    expect(button, `a round button "${name}" at its place`).toBeDefined();
    fire(button, event);
  };
  const tapColumn = (x: number, y: number): void => {
    const target = shown
      .filter(
        (item) =>
          item.kind === 'rectangle' &&
          item.listeners.length > 0 &&
          Math.abs(x - item.x) <= item.width / 2 &&
          Math.abs(y - item.y) <= item.height / 2,
      )
      .at(-1);
    expect(target, `something answers a tap at (${x}, ${y})`).toBeDefined();
    fire(target, 'pointerdown', target === undefined ? 0 : x - target.x + target.width / 2);
  };
  const tapLabel = (label: string): void => {
    const item = shown.find((other) => other.label === label);
    expect(item, `"${label}" on the screen`).toBeDefined();
    tapColumn(item?.x ?? Number.NaN, item?.y ?? Number.NaN);
  };

  return {
    body: (): { x: number; y: number } => {
      const body = shown.find(({ kind, label }) => kind === 'image' && BODY_URLS.includes(urls.get(label)));
      expect(body, 'the person in the room').toBeDefined();
      return { x: body?.x ?? Number.NaN, y: body?.y ?? Number.NaN };
    },
    press: (name: RoomButtonName): void => fireButton(name, 'pointerdown'),
    lift: (name: RoomButtonName): void => fireButton(name, 'pointerup'),
    frame: (): void => {
      now += FRAME_MS;
      if (!sleeping) training.update(now, FRAME_MS);
      updateHud();
    },
    // the player changes the answers on the setup screen and comes back to the room
    changeTo: (newGender: Gender, newAge: number): void => {
      fireButton('settings', 'pointerdown');
      tapLabel((newGender === 'girl' ? GIRL : BOY).key);
      tapColumn(AGE_LINE.left + ((newAge - AGE_MIN) / (AGE_MAX - AGE_MIN)) * AGE_LINE.width, AGE_LINE.y);
      tapLabel(TEXTS.ka.ready);
    },
    character,
  };
}

// window pixels walked in the same time
function walkedWay(room: Game, side: 'left' | 'right' = 'left'): number {
  const start = room.body().x;
  room.press(side);
  for (let passed = 0; passed < WALK_MS; passed += FRAME_MS) {
    room.frame();
  }
  room.lift(side);
  room.frame();
  return Math.abs(start - room.body().x);
}

// window pixels from the floor to the top of the jump
function jumpTop(room: Game): number {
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
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('walks a longer way at 10 than at 3, the longest from 18 to 40, and at 50 a shorter one than at 3 (AC4)', () => {
    for (const gender of GENDERS) {
      const way = (age: number): number => walkedWay(openRoom(gender, age));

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
      const girl = walkedWay(openRoom('girl', age));
      const boy = walkedWay(openRoom('boy', age));

      expect(girl, `at ${age}`).toBeGreaterThan(boy);
      expectShare(girl, boy, 1.15, `share of the way of a boy of ${age}`);
    }
  });

  it('jumps by the same age rule, and higher as a boy than as a girl of the same age (AC6)', () => {
    for (const gender of GENDERS) {
      const top = (age: number): number => jumpTop(openRoom(gender, age));

      expect(top(50), `${gender} of 50 jumps`).toBeGreaterThan(0);
      expect(top(3), `${gender} of 3 against 50`).toBeGreaterThan(top(50));
      expect(top(10), `${gender} of 10 against 3`).toBeGreaterThan(top(3));
      expect(top(18), `${gender} of 18 against 10`).toBeGreaterThan(top(10));
      expect(top(40), `${gender} of 40 against 18`).toBeCloseTo(top(18), 3);
    }
    for (const age of [3, 10, 30, 50]) {
      expectShare(jumpTop(openRoom('girl', age)), jumpTop(openRoom('boy', age)), 0.8, `share of the jump of a boy of ${age}`);
    }
  });

  it('walks and jumps by the new age and gender after every change through the settings button (AC4)', () => {
    const room = openRoom('boy', 30);
    const items = new Map([[STORAGE_KEY, JSON.stringify(room.character)]]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
    });
    vi.stubGlobal('document', { createElement: () => ({ style: {}, addEventListener: () => undefined, blur: () => undefined }) });
    const man = { way: walkedWay(room), top: jumpTop(room) };

    for (const { gender, age, way, top } of [
      { gender: 'girl', age: 30, way: 1.15, top: 0.8 },
      { gender: 'girl', age: 50, way: 0.2875, top: 0.2 },
      { gender: 'boy', age: 10, way: 0.733, top: 0.733 },
    ] as const) {
      room.changeTo(gender, age);

      expectShare(walkedWay(room), man.way, way, `a ${gender} of ${age} after the change: share of the way of a man`);
      expectShare(jumpTop(room), man.top, top, `a ${gender} of ${age} after the change: share of the jump of a man`);
    }
  });

  it('walks and jumps by its age and gender in the hall too (AC4)', () => {
    const inHall = (gender: Gender, age: number) => {
      const hall = openRoom(gender, age, 'hall');
      // it comes in at the left edge
      expect(hall.body().x, 'left edge of the hall').toBeLessThan(openRoom(gender, age).body().x);
      return { way: walkedWay(hall, 'right'), top: jumpTop(hall) };
    };
    const man = inHall('boy', 30);

    expect(man.way, 'way of a man').toBeGreaterThan(0);
    for (const { gender, age, way, top } of [
      { gender: 'girl', age: 30, way: 1.15, top: 0.8 },
      { gender: 'girl', age: 50, way: 0.2875, top: 0.2 },
      { gender: 'boy', age: 3, way: 0.5, top: 0.5 },
    ] as const) {
      const person = inHall(gender, age);

      expectShare(person.way, man.way, way, `a ${gender} of ${age}: share of the way of a man`);
      expectShare(person.top, man.top, top, `a ${gender} of ${age}: share of the jump of a man`);
    }
  });
});
