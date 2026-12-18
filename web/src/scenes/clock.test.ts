import { afterEach, beforeEach, describe, expect, it, vi, assert } from 'vitest';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { type Language, saveLanguage } from '../language';
import { ClockScene, clockText } from './clock';
import { clockStripHeight, clockPlace } from './clock-place';
import { buttonLayout, roomLayout, TrainingScene } from './training';
import { type BootstrapSeed } from '../meet/gameplay';
import { serverMeeting } from '../meet/meeting';
import { AuthoritySocket, SESSION, SNAPSHOT } from '../test-support/authority-harness';
import { FakeGame, tapHand, walkTo, goThrough } from '../test-support/fake-game';

const sceneRuntime = vi.hoisted(() => ({ scene: undefined as unknown, scenes: [] as object[] }));
vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) { sceneRuntime.scene = this; sceneRuntime.scenes.push(this); } },
}));

describe('clock', () => {
const LANGUAGE_KEY = 'gladius.language';
// of real time: a game minute takes three seconds
const MINUTE_MS = 3_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const FRAME_MS = 16;
// a frame of the night: an hour and a half of the game
const NIGHT_FRAME_MS = 250;
const FULL_HD: WindowSize = { width: 1920, height: 1080 };
const DESKTOP: WindowSize = { width: 1280, height: 720 };
const PHONE: WindowSize = { width: 390, height: 844 };
const SMALL_PHONE: WindowSize = { width: 320, height: 568 };
// a rendered line is taller than its font size; 1.2 is the usual line height of a sans-serif font
const LINE_HEIGHT = 1.2;
// the same ratio bounds most sans-serif text
const GLYPH_WIDTH = 0.6;

// Monday to Sunday at 8:00
const WEEK: Readonly<Record<Language, readonly string[]>> = {
  ka: [
    'ორშაბათი, 8:00',
    'სამშაბათი, 8:00 · ვარჯიში 10:00',
    'ოთხშაბათი, 8:00',
    'ხუთშაბათი, 8:00 · ვარჯიში 10:00',
    'პარასკევი, 8:00',
    'შაბათი, 8:00 · ვარჯიში 17:00',
    'კვირა, 8:00',
  ],
  ru: [
    'Понедельник, 8:00',
    'Вторник, 8:00 · Тренировка 10:00',
    'Среда, 8:00',
    'Четверг, 8:00 · Тренировка 10:00',
    'Пятница, 8:00',
    'Суббота, 8:00 · Тренировка 17:00',
    'Воскресенье, 8:00',
  ],
  uk: [
    'Понеділок, 8:00',
    'Вівторок, 8:00 · Тренування 10:00',
    'Середа, 8:00',
    'Четвер, 8:00 · Тренування 10:00',
    "П'ятниця, 8:00",
    'Субота, 8:00 · Тренування 17:00',
    'Неділя, 8:00',
  ],
  en: [
    'Monday, 8:00',
    'Tuesday, 8:00 · Training 10:00',
    'Wednesday, 8:00',
    'Thursday, 8:00 · Training 10:00',
    'Friday, 8:00',
    'Saturday, 8:00 · Training 17:00',
    'Sunday, 8:00',
  ],
};

type WindowSize = { readonly width: number; readonly height: number };
type ScreenName = 'title' | 'character-setup' | 'training';
type Handler = (...args: unknown[]) => unknown;
type ShownText = {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  originX: number;
  originY: number;
  visible: boolean;
  interactive: boolean;
};

type ClockScreen = {
  readonly text: () => ShownText;
  readonly words: () => string;
  readonly clock: () => GameClock;
  readonly open: (screen: ScreenName) => void;
  readonly run: (ms: number, frameMs?: number) => void;
  readonly resize: (size: WindowSize) => void;
};

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function fontSizeOf(size: string | number): number {
  return typeof size === 'number' ? size : Number.parseFloat(size);
}

function widthOf({ text, fontSize }: ShownText): number {
  return text.length * fontSize * GLYPH_WIDTH;
}

function textObject(shown: ShownText): object {
  const set = (changes: Partial<ShownText>): object => Object.assign(shown, changes) && self;
  const self: object = withFallback({
    get text(): string {
      return shown.text;
    },
    get width(): number {
      return widthOf(shown);
    },
    get height(): number {
      return shown.fontSize * LINE_HEIGHT;
    },
    setText: (text: string) => set({ text }),
    setPosition: (x = 0, y = x) => set({ x, y }),
    setX: (x = 0) => set({ x }),
    setY: (y = 0) => set({ y }),
    setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
    setFontSize: (size: string | number) => set({ fontSize: fontSizeOf(size) }),
    setVisible: (visible: boolean) => set({ visible }),
    setInteractive: () => set({ interactive: true }),
  });
  return self;
}

// the clock over the screens of the game, which opens on the intro
function startClock(size: WindowSize = DESKTOP): ClockScreen {
  const texts: ShownText[] = [];
  const registry = new Map<string, unknown>();
  const resizeHandlers: { handler: Handler; context: unknown }[] = [];
  let openScreen: ScreenName = 'title';
  let now = 0;
  const scale = withFallback({
    width: size.width,
    height: size.height,
    gameSize: { ...size },
    on: (event: string, handler: Handler, context?: unknown) => event === 'resize' && resizeHandlers.push({ handler, context }),
  });
  const scene = new ClockScene();
  Object.assign(scene, {
    scale,
    registry: {
      get: (key: string) => registry.get(key),
      set: (key: string, value: unknown) => registry.set(key, value),
      has: (key: string) => registry.has(key),
    },
    events: withFallback({}),
    scene: withFallback({ isActive: (key: string) => key === openScreen }),
    add: withFallback({
      text: (x: number, y: number, text: string, style: { readonly fontSize?: string | number } = {}) => {
        const shown: ShownText = {
          text,
          x,
          y,
          fontSize: fontSizeOf(style.fontSize ?? 0),
          originX: 0,
          originY: 0,
          visible: true,
          interactive: false,
        };
        texts.push(shown);
        return textObject(shown);
      },
    }),
  });
  scene.create();

  const onlyText = (): ShownText => {
    const visible = texts.filter((shown) => shown.visible);
    const [shown] = visible;
    expect(visible, 'the texts of the clock').toHaveLength(1);
    if (shown === undefined) {
      throw new Error('the clock shows no text');
    }
    return shown;
  };
  return {
    text: onlyText,
    words: () => onlyText().text,
    clock: () => {
      const clock = registry.get(GAME_CLOCK_KEY);
      expect(clock, 'the clock in the game registry').toBeInstanceOf(GameClock);
      if (!(clock instanceof GameClock)) {
        throw new Error('the game registry has no clock');
      }
      return clock;
    },
    open: (screen) => {
      openScreen = screen;
    },
    run: (ms, frameMs = MINUTE_MS) => {
      for (let passed = 0; passed < ms; passed += frameMs) {
        now += frameMs;
        scene.update(now, frameMs);
      }
    },
    resize: ({ width, height }) => {
      Object.assign(scale, { width, height, gameSize: { width, height } });
      for (const { handler, context } of resizeHandlers) {
        handler.call(context, { width, height });
      }
    },
  };
}

function clockAfter(realMs: number): GameClock {
  const clock = new GameClock();
  clock.run(realMs);
  return clock;
}

function expectAtTheTop(screen: ClockScreen, size: WindowSize): void {
  const at = `${size.width}x${size.height}`;
  const shown = screen.text();
  const { settings } = buttonLayout(size.width, size.height);
  const top = shown.y - shown.originY * shown.fontSize * LINE_HEIGHT;

  expect(shown.fontSize, `${at}: font size`).toBeGreaterThan(0);
  expect(shown.originX, `${at}: origin across`).toBe(0.5);
  expect(shown.x, `${at}: in the middle`).toBeCloseTo(size.width / 2, 5);
  expect(top, `${at}: top edge in the window`).toBeGreaterThanOrEqual(0);
  expect(top + shown.fontSize * LINE_HEIGHT, `${at}: in the strip at the top`).toBeLessThanOrEqual(clockStripHeight(size.width, size.height));
  expect(shown.x - widthOf(shown) / 2, `${at}: clear of the settings button`).toBeGreaterThanOrEqual(settings.x + settings.radius);
  expect(shown.interactive, `${at}: takes a tap`).toBe(false);
}

function device(language: Language): void {
  const items = new Map([[LANGUAGE_KEY, String(language)]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
  });
}

beforeEach(() => {
  device('en');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('clockText', () => {
  it('names the day, the time and the training of every day of the week, in all four languages', () => {
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      const week = Array.from({ length: 7 }, (_, day) => clockText(clockAfter(day * DAY_MS), language));

      expect(week, language).toEqual(WEEK[language]);
    }
  });

  it('writes the hour without and the minute with a leading zero', () => {
    expect(clockText(clockAfter(5 * MINUTE_MS), 'en')).toBe('Monday, 8:05');
    expect(clockText(clockAfter(16 * HOUR_MS), 'en')).toBe('Tuesday, 0:00 · Training 10:00');
    expect(clockText(clockAfter(15 * HOUR_MS + 59 * MINUTE_MS), 'en')).toBe('Monday, 23:59');
  });
});

describe('ClockScene', () => {
  it('shows Monday, 8:00 at the top in the middle of the window when the game opens', () => {
    const screen = startClock();

    expect(screen.words()).toBe('Monday, 8:00');
    expectAtTheTop(screen, DESKTOP);
  });

  it('waits at 8:00 on the intro and the first character setup, and starts in the room', () => {
    const screen = startClock();

    screen.run(30 * MINUTE_MS);
    expect(screen.words(), 'on the intro').toBe('Monday, 8:00');

    screen.open('character-setup');
    screen.run(30 * MINUTE_MS);
    expect(screen.words(), 'on the character setup').toBe('Monday, 8:00');

    screen.open('training');
    screen.run(MINUTE_MS);
    expect(screen.words(), 'in the room').toBe('Monday, 8:01');
  });

  it('shows a minute more on each three seconds in the room, and the next day after 23:59', () => {
    const screen = startClock();
    screen.open('training');

    screen.run(90 * MINUTE_MS);
    expect(screen.words()).toBe('Monday, 9:30');

    screen.run(14 * HOUR_MS + 29 * MINUTE_MS);
    expect(screen.words()).toBe('Monday, 23:59');

    screen.run(MINUTE_MS);
    expect(screen.words()).toBe('Tuesday, 0:00 · Training 10:00');
  });

  it('stops on the character setup screen, and goes on from the same minute in the room', () => {
    const screen = startClock();
    screen.open('training');
    screen.run(12 * MINUTE_MS);

    screen.open('character-setup');
    screen.run(2 * HOUR_MS);
    expect(screen.words(), 'on the character setup').toBe('Monday, 8:12');

    screen.open('training');
    screen.run(MINUTE_MS);
    expect(screen.words(), 'back in the room').toBe('Monday, 8:13');
  });

  it('shows the next morning on the next frame after the night in the bed', () => {
    const screen = startClock();
    screen.open('training');
    screen.run(MINUTE_MS);

    screen.clock().fallAsleep();
    screen.run(FRAME_MS, 60_000);

    expect(screen.words()).toBe('Tuesday, 8:00 · Training 10:00');
  });

  it('runs fast over the room while the character sleeps, hour after hour until 8:00, and then at the everyday speed', () => {
    const screen = startClock();
    expect(screen.words(), 'before the night').toBe('Monday, 8:00');
    screen.open('training');
    screen.clock().fallAsleep();

    const night: string[] = [];
    for (let frame = 0; frame < 16; frame += 1) {
      screen.run(NIGHT_FRAME_MS, NIGHT_FRAME_MS);
      night.push(screen.words());
    }

    expect(night).toEqual([
      'Monday, 9:30',
      'Monday, 11:00',
      'Monday, 12:30',
      'Monday, 14:00',
      'Monday, 15:30',
      'Monday, 17:00',
      'Monday, 18:30',
      'Monday, 20:00',
      'Monday, 21:30',
      'Monday, 23:00',
      'Tuesday, 0:30 · Training 10:00',
      'Tuesday, 2:00 · Training 10:00',
      'Tuesday, 3:30 · Training 10:00',
      'Tuesday, 5:00 · Training 10:00',
      'Tuesday, 6:30 · Training 10:00',
      'Tuesday, 8:00 · Training 10:00',
    ]);
    // half a minute over, so the frame that ends the night cannot decide the minute
    screen.run(1.5 * MINUTE_MS, NIGHT_FRAME_MS);
    expect(screen.words(), 'in the morning').toBe('Tuesday, 8:01 · Training 10:00');
  });

  it('opens in the language saved on the device', () => {
    device('uk');

    expect(startClock().words()).toBe('Понеділок, 8:00');
  });

  it('changes its language at once on the intro, without a frame', () => {
    const screen = startClock();

    for (const [language, words] of [
      ['ka', 'ორშაბათი, 8:00'],
      ['ru', 'Понедельник, 8:00'],
      ['uk', 'Понеділок, 8:00'],
      ['en', 'Monday, 8:00'],
    ] as const) {
      saveLanguage(language);

      expect(screen.words(), language).toBe(words);
    }
  });

  it('changes its language and keeps it on the next frames, also when the device cannot save it', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('SecurityError: the operation is insecure');
      },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const screen = startClock();
    saveLanguage('ru');

    expect(screen.words(), 'at once').toBe('Понедельник, 8:00');

    screen.open('training');
    screen.run(MINUTE_MS);

    expect(screen.words(), 'a minute later').toBe('Понедельник, 8:01');
  });

  it('moves to the new middle of the window after a resize and a rotation', () => {
    const screen = startClock(FULL_HD);

    for (const size of [PHONE, { width: PHONE.height, height: PHONE.width }, SMALL_PHONE, DESKTOP]) {
      screen.resize(size);

      expectAtTheTop(screen, size);
    }
  });

  it('keeps a longer text of a training day clear of the buttons on a small phone', () => {
    device('ka');
    const screen = startClock(SMALL_PHONE);
    expect(screen.words()).toBe('ორშაბათი, 8:00');
    screen.open('training');

    screen.run(3 * DAY_MS, 10 * MINUTE_MS);

    expect(screen.words()).toBe('ხუთშაბათი, 8:00 · ვარჯიში 10:00');
    expectAtTheTop(screen, SMALL_PHONE);
  });
});
});

describe('clock-emblem', () => {
const SMALLEST_SIDE = 320;
const LARGEST_SIDE = 3_840;
const STEP = 20;

describe("the clock over the emblem of the player's room", () => {
  it('leaves the emblem clear in windows of every shape, also in square ones (TECH-124 AC9)', () => {
    const covered: string[] = [];
    for (let width = SMALLEST_SIDE; width <= LARGEST_SIDE; width += STEP) {
      for (let height = SMALLEST_SIDE; height <= LARGEST_SIDE; height += STEP) {
        const { y } = roomLayout(width, height).emblem;
        // also a place that is no number is wrong
        if (!(y >= clockStripHeight(width, height))) {
          covered.push(`${width}x${height}`);
        }
      }
    }

    expect(covered, 'windows with the clock over the emblem').toEqual([]);
  });
});
});

describe('clock-place', () => {
// a rendered line is taller than its font size; 1.2 is the usual line height of a sans-serif font
const LINE_HEIGHT = 1.2;
const MIN_FONT_SIZE = 16;
const MAX_FONT_SIZE = 32;

type WindowSize = { readonly width: number; readonly height: number };

const USUAL_WINDOWS: readonly WindowSize[] = [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 820, height: 1180 },
  { width: 1180, height: 820 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];

const EXTREME_WINDOWS: readonly WindowSize[] = [
  { width: 320, height: 480 },
  { width: 480, height: 320 },
  { width: 320, height: 2160 },
  { width: 3840, height: 480 },
  { width: 2160, height: 3840 },
  { width: 3840, height: 2160 },
];

function expectClockInItsPlace({ width, height }: WindowSize): void {
  const at = `${width}x${height}`;
  const { x, y, fontSize, maxWidth } = clockPlace(width, height);
  const strip = clockStripHeight(width, height);
  const { settings } = buttonLayout(width, height);

  expect(fontSize, `${at}: font size`).toBeGreaterThanOrEqual(MIN_FONT_SIZE);
  expect(fontSize, `${at}: font size`).toBeLessThanOrEqual(MAX_FONT_SIZE);
  expect(x, `${at}: in the middle`).toBeCloseTo(width / 2, 5);
  expect(maxWidth, `${at}: the widest text`).toBeGreaterThan(0);
  expect(x - maxWidth / 2, `${at}: clear of the settings button`).toBeGreaterThanOrEqual(settings.x + settings.radius);
  expect(x + maxWidth / 2, `${at}: as far from the right edge`).toBeLessThanOrEqual(width - settings.x - settings.radius);
  expect(y, `${at}: top edge inside the window`).toBeGreaterThanOrEqual(0);
  expect(y + fontSize * LINE_HEIGHT, `${at}: inside its strip`).toBeLessThanOrEqual(strip);
  expect(strip, `${at}: the strip ends above the emblem`).toBeLessThanOrEqual(roomLayout(width, height).emblem.y);
}

describe('the place of the clock', () => {
  it('is in the window, clear of the settings button and the emblem, on a phone, an iPad and a desktop', () => {
    for (const size of USUAL_WINDOWS) {
      expectClockInItsPlace(size);
    }
  });

  it('is in the window, clear of the settings button and the emblem, in very small, wide and tall windows', () => {
    for (const size of EXTREME_WINDOWS) {
      expectClockInItsPlace(size);
    }
  });
});
});

describe('first-solo-calendar', () => {
const APP_SEED: BootstrapSeed = {
  soloTimeMs: 480_000,
  profile: { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
  inventory: { slots: [undefined, undefined, undefined, undefined] },
};



beforeEach(() => {
  vi.useFakeTimers();
  AuthoritySocket.all = [];
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } });
  vi.stubGlobal('location', new URL('https://game.test/'));
  vi.stubGlobal('WebSocket', AuthoritySocket);
});
afterEach(() => { vi.clearAllTimers(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('initial solo Session calendar adoption (TECH-150 B5)', () => {
  it('adopts a non-echo first solo calendar and its training reminder without inventing elapsed duration', () => {
    const clock = new GameClock();
    const meeting = serverMeeting(clock);
    try {
      meeting.initialize(APP_SEED);
      meeting.start();
      const socket = AuthoritySocket.all[0];
      assert(socket !== undefined);
      socket.open();
      expect(socket.messages()[0]).toMatchObject({ version: 2, openGame: { create: { soloTimeMs: 480_000 } } });
      clock.run(6_000);
      expect(clock.worldTime()).toEqual({ totalMs: 482_000, elapsedMs: 2_000, mode: 'solo' });
      socket.receive({ session: { ...SESSION, sequence: 1, mode: 1, gameTimeMs: 2_040_000 } });
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, gameTimeMs: 2_040_000, resumeCredential: new Uint8Array(32).fill(7) } });
      socket.receive({ openResult: { status: 1, generation: 1, ownerSequence: 1 } });
      expect.soft(clock.totalMs(), 'the first solo snapshot can be a final demoted calendar, not a Join echo').toBe(2_040_000);
      expect.soft(clock.rebaseMs(), 'calendar adoption records only the signed source correction').toBe(1_558_000);
      expect(clock.worldTime().elapsedMs).toBe(2_000);
      expect.soft(clockText(clock, 'en')).toBe('Tuesday, 10:00 · Training 10:00');
      clock.run(3_000);
      expect.soft(clock.totalMs(), 'solo play continues from the adopted calendar').toBe(2_041_000);
      expect(clock.worldTime().elapsedMs).toBe(3_000);
    } finally {
      meeting.destroy();
    }
  });

  it('preserves genuine post-Join solo advancement when the first solo snapshot echoes that Join', () => {
    const clock = new GameClock();
    const meeting = serverMeeting(clock);
    try {
      meeting.initialize(APP_SEED);
      meeting.start();
      const socket = AuthoritySocket.all[0];
      assert(socket !== undefined);
      socket.open();
      expect(socket.messages()[0]).toMatchObject({ version: 2, openGame: { create: { soloTimeMs: 480_000 } } });
      clock.run(6_000);
      socket.receive({ session: { ...SESSION, sequence: 1, mode: 1, gameTimeMs: 480_000 } });
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, gameTimeMs: 480_000, resumeCredential: new Uint8Array(32).fill(7) } });
      socket.receive({ openResult: { status: 1, generation: 1, ownerSequence: 1 } });
      expect(clock.worldTime()).toEqual({ totalMs: 482_000, elapsedMs: 2_000, mode: 'solo' });
      expect(clock.rebaseMs()).toBe(0);
      clock.run(3_000);
      expect(clockText(clock, 'en')).toBe('Monday, 8:03');
      expect(clock.worldTime()).toEqual({ totalMs: 483_000, elapsedMs: 3_000, mode: 'solo' });
    } finally {
      meeting.destroy();
    }
  });
});
});

describe('arrival-correction', () => {
const runtime = sceneRuntime;


beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('retained platform arrival under a shared calendar', () => {
  it.each([
    { direction: 'forward', target: 905_000 },
    { direction: 'backward', target: 485_000 },
  ])('preserves the remaining door interval through a $direction source correction', ({ target }) => {
    for (const elapsed of [1_499, 1_500]) {
      const clock = new GameClock();
      clock.run(40_500);
      const game = new FakeGame({
        room: 'samgori', from: 'firstTrain', kimonoOn: true,
        arrival: { train: 'firstTrain', boardedAt: 'varketili', startedMs: 490_000 },
      }, { clock });
      walkTo(game, 'trainDoor');
      const state = { epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: target } as const;
      clock.applySession(state);
      game.resize(game.window);
      vi.advanceTimersByTime(3_000);
      clock.applySession({ ...state, sequence: 2, gameTimeMs: target + 1_000 });
      vi.advanceTimersByTime(3 * (elapsed - 1_000));
      game.resize(game.window);
      expect(clock.worldTime()).toEqual({ totalMs: target + elapsed, elapsedMs: 13_500 + elapsed, mode: 'shared' });
      tapHand(game, 'trainDoor');
      game.run(1_000);
      const expected = elapsed === 1_499 ? 'firstTrain' : 'firstTrainBack';
      expect(game.opened, `elapsed game time ${elapsed}`).toEqual([expected]);
      expect(game.room).toBe(expected);
    }
  });

  it('preserves the actual arrival when source correction occurs after restart data is handed off', () => {
    const clock = new GameClock();
    clock.run(30_000);
    const game = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true }, { clock });
    walkTo(game, 'trainDoor');
    clock.run(10_500);
    game.run(20);
    const scene = runtime.scene;
    expect(scene).toBeInstanceOf(TrainingScene);
    if (!(scene instanceof TrainingScene)) return;
    const restart = scene.scene.restart.bind(scene.scene);
    vi.spyOn(scene.scene, 'restart').mockImplementation((data) => {
      const result = restart(data);
      if (data !== null && typeof data === 'object' && 'room' in data && data.room === 'samgori') {
        clock.applySession({ epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: 905_000 });
      }
      return result;
    });
    tapHand(game, 'trainDoor');
    game.run(1_000);
    expect(game.room).toBe('samgori');
    expect(clock.worldTime()).toEqual({ totalMs: 905_000, elapsedMs: 13_500, mode: 'shared' });
    walkTo(game, 'trainDoor');
    tapHand(game, 'trainDoor');
    game.run(1_000);
    expect(game.opened).toEqual(['samgori', 'firstTrain']);
    expect(game.room).toBe('firstTrain');
  });
});
});

describe('arrival-origin', () => {
const runtime = sceneRuntime;


beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

it('carries a nonzero arrival origin through a backward queued correction and repeated consumers', () => {
  const clock = new GameClock();
  clock.run(30_000);
  const state = { epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: 900_000 } as const;
  clock.applySession(state);
  expect(clock.rebaseMs()).toBe(410_000);
  const game = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true }, { clock });
  walkTo(game, 'trainDoor');
  for (const sequence of [2, 3, 4]) {
    vi.advanceTimersByTime(3_000);
    clock.applySession({ ...state, sequence, gameTimeMs: 900_000 + (sequence - 1) * 1_000 });
  }
  vi.advanceTimersByTime(1_500);
  game.run(20);
  const scene = runtime.scene;
  expect(scene).toBeInstanceOf(TrainingScene);
  if (!(scene instanceof TrainingScene)) return;
  const restart = scene.scene.restart.bind(scene.scene);
  let captured = false;
  vi.spyOn(scene.scene, 'restart').mockImplementation((data) => {
    const result = restart(data);
    if (data !== null && typeof data === 'object' && 'room' in data && data.room === 'samgori') {
      expect(data).toMatchObject({ arrival: { train: 'firstTrain', boardedAt: 'varketili', startedMs: 900_000, rebaseMs: 410_000 } });
      captured = true;
      clock.disconnect();
      clock.applySession({ epoch: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', sequence: 1, mode: 'shared', gameTimeMs: 485_000 });
    }
    return result;
  });
  tapHand(game, 'trainDoor');
  game.run(1_000);
  expect(captured).toBe(true);
  expect(game.room).toBe('samgori');
  for (let repeat = 0; repeat < 4; repeat += 1) {
    game.resize(game.window);
    game.run(20);
  }
  expect(clock.rebaseMs()).toBe(-8_500);
  expect(clock.worldTime()).toEqual({ totalMs: 485_000, elapsedMs: 13_500, mode: 'shared' });
  walkTo(game, 'trainDoor');
  tapHand(game, 'trainDoor');
  game.run(1_000);
  expect(game.opened).toEqual(['samgori', 'firstTrain']);
  expect(game.room).toBe('firstTrain');
});
});

describe('scene-progress', () => {
const runtime = sceneRuntime;


beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }); });
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('source-corrected activity state', () => {
  it('carries the remaining cooking duration through forward and backward corrections and room restarts', () => {
    const clock = new GameClock();
    clock.run(3_000);
    const game = new FakeGame({ room: 'kitchen', from: 'hall', cooking: { dish: 'pie', startedMs: 480_000, rebaseMs: 0 } }, { clock });
    const scene = runtime.scene;
    expect(scene).toBeInstanceOf(TrainingScene);
    if (!(scene instanceof TrainingScene)) return;
    const restart = vi.spyOn(scene.scene, 'restart');
    clock.applySession({ epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: 900_000 });
    game.run(20);
    goThrough(game, 'left', 'hall');
    expect(restart.mock.calls.at(-1)?.[0]).toMatchObject({
      room: 'hall', cooking: { dish: 'pie', startedMs: 899_000, rebaseMs: 419_000 },
    });
    const returnToKitchen = vi.spyOn(scene.scene, 'restart');
    clock.disconnect();
    clock.run(3_000);
    clock.applySession({ epoch: 'abcdef0123456789abcdef0123456789', sequence: 1, mode: 'shared', gameTimeMs: 480_000 });
    game.run(20);
    goThrough(game, 'right', 'kitchen');
    expect(returnToKitchen.mock.calls.at(-1)?.[0]).toMatchObject({
      room: 'kitchen', cooking: { dish: 'pie', startedMs: 478_000, rebaseMs: -2_000 },
    });
    expect(clock.totalMs()).toBe(480_000);
  });

  it('does not complete a train leg when resize arrives between a calendar correction and the next update', () => {
    const clock = new GameClock();
    const game = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true }, { clock });
    walkTo(game, 'trainDoor');
    clock.run(3_000);
    game.run(20);
    clock.applySession({ epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: 900_000 });
    game.resize(game.window);
    tapHand(game, 'trainDoor');
    game.run(1_000);
    expect(game.opened).toEqual([]);
    expect(game.room).toBe('firstTrain');
  });
});
});
