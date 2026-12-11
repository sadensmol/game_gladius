import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { type Language, saveLanguage } from '../language';
import { ClockScene, clockText } from './clock';
import { clockStripHeight } from './clock-place';
import { buttonLayout } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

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
