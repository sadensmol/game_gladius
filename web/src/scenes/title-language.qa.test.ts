import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TRAINER_WELCOME } from '../assets';
import { TitleScene } from './title';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

const CANVAS_WIDTH = 1280;
const CANVAS_HEIGHT = 720;
const LANGUAGE_KEY = 'gladius.language';
const FIGHTER_KEY = 'bjj-fighter';
const LOGO_KEY = 'gladius-logo';
const CHARACTER_SETUP_KEY = 'character-setup';
const BUILD = 'game_gladius sha-abc1234';
const FRAME_MS = 10;
const SWITCH_GRACE_MS = 1000;
// longer than any greeting: the phrase and the pause before the next screen
const WAIT_AFTER_TAP_MS = 10_000;
const WAV_DATA_URL_SEPARATOR = ';base64,';
// the chosen button has the 6-unit frame of the setup screen; a plain button has a thin border
const FRAME_MIN_WIDTH = 4;
// an SVG loaded without a raster size keeps the size of its 400x400 viewBox
const SVG_NATIVE_SIZE = 400;
const BITMAP_NATIVE_SIZE = 1000;
// a rendered line is taller than its font size; 1.2 is the usual line height of a sans-serif font
const LINE_HEIGHT = 1.2;
// a monospace glyph is about 0.6 of its font size wide; the same ratio bounds most sans-serif text
const GLYPH_WIDTH = 0.6;

type Code = 'ka' | 'ru' | 'uk' | 'en';
const CODES: readonly Code[] = ['ka', 'ru', 'uk', 'en'];
const NAME: Readonly<Record<Code, string>> = { ka: 'ქართული', ru: 'Русский', uk: 'Українська', en: 'English' };
const SUBTITLE: Readonly<Record<Code, string>> = {
  ka: 'BJJ ვარჯიში და სწავლება',
  ru: 'Тренировки и обучение BJJ',
  uk: 'Тренування та навчання BJJ',
  en: 'BJJ training and teaching',
};
const PAGE_TITLE: Readonly<Record<Code, string>> = {
  ka: 'Gladius — BJJ ვარჯიში',
  ru: 'Gladius — тренировки BJJ',
  uk: 'Gladius — тренування BJJ',
  en: 'Gladius — BJJ training',
};
const WELCOME_KEY: Readonly<Record<Code, string>> = {
  ka: 'trainer-welcome-ka',
  ru: 'trainer-welcome-ru',
  uk: 'trainer-welcome-uk',
  en: 'trainer-welcome-en',
};

type SoundMode = 'working' | 'muted';
type Handler = (...args: unknown[]) => unknown;
type Listener = { event: string; fn: Handler; once: boolean };
type Kind = 'image' | 'text' | 'rectangle' | 'other';
type Item = {
  kind: Kind;
  firstTexture: string;
  texture: string;
  text: string;
  x: number;
  y: number;
  baseWidth: number;
  baseHeight: number;
  scaleX: number;
  scaleY: number;
  originX: number;
  originY: number;
  fontSize: number;
  strokeWidth: number;
  visible: boolean;
  interactive: boolean;
  listeners: Listener[];
  self: unknown;
};
type Box = { left: number; top: number; right: number; bottom: number };
type Loaded = { kind: 'image' | 'svg' | 'audio'; key: string; config: unknown };
type Timer = { at: number; delay: number; repeatsLeft: number; callback: Handler; scope: unknown; args: unknown[]; removed: boolean };
type Page = { documentElement: { lang: string }; title: string };

type FakeScene = {
  loaded: Loaded[];
  plays: string[];
  starts: { at: number; key: string }[];
  textureCalls: string[];
  now: () => number;
  shownTexts: () => string[];
  textShown: (text: string) => boolean;
  languageNamesLeftToRight: () => string[];
  framed: () => string[];
  textBox: (text: string) => Box | undefined;
  imageBox: (key: string) => Box | undefined;
  tapText: (text: string) => void;
  tapFighter: () => void;
  advance: (ms: number) => void;
};

// a Map-backed Storage, as strict as the browser's: absent keys read as null, values are kept as strings
class DeviceStorage {
  readonly items = new Map<string, string>();

  get length(): number {
    return this.items.size;
  }

  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, String(value));
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }

  clear(): void {
    this.items.clear();
  }
}

function fontSizeOf(size: unknown): number {
  return typeof size === 'number' ? size : Number.parseFloat(String(size));
}

function startScene(mode: SoundMode = 'working'): FakeScene {
  const loaded: Loaded[] = [];
  const plays: string[] = [];
  const starts: { at: number; key: string }[] = [];
  const textureCalls: string[] = [];
  const timers: Timer[] = [];
  const items: Item[] = [];
  let now = 0;
  let shutdownPending = false;
  let stopped = false;

  const nativeSize = (key: string): { width: number; height: number } => {
    const load = loaded.find((l) => l.key === key);
    const config = load?.config;
    if (load?.kind === 'svg' && typeof config === 'object' && config !== null && 'width' in config && 'height' in config) {
      return { width: Number(config.width), height: Number(config.height) };
    }
    const size = load?.kind === 'svg' ? SVG_NATIVE_SIZE : BITMAP_NATIVE_SIZE;
    return { width: size, height: size };
  };

  const unscaledSize = (item: Item): { width: number; height: number } => {
    switch (item.kind) {
      case 'text':
        return { width: item.text.length * item.fontSize * GLYPH_WIDTH, height: item.fontSize * LINE_HEIGHT };
      case 'image':
        return item.baseWidth > 0 ? { width: item.baseWidth, height: item.baseHeight } : nativeSize(item.texture);
      case 'rectangle':
      case 'other':
        return { width: item.baseWidth, height: item.baseHeight };
    }
  };

  const emit = (item: Item, event: string, ...args: unknown[]): void => {
    for (const listener of item.listeners.filter((l) => l.event === event)) {
      if (listener.once) {
        item.listeners.splice(item.listeners.indexOf(listener), 1);
      }
      listener.fn(...args);
    }
  };

  const track = (kind: Kind, init: Partial<Item>): unknown => {
    const item: Item = {
      kind,
      firstTexture: '',
      texture: '',
      text: '',
      x: 0,
      y: 0,
      baseWidth: 0,
      baseHeight: 0,
      scaleX: 1,
      scaleY: 1,
      originX: kind === 'text' ? 0 : 0.5,
      originY: kind === 'text' ? 0 : 0.5,
      fontSize: 0,
      strokeWidth: 0,
      visible: true,
      interactive: false,
      listeners: [],
      self: undefined,
      ...init,
    };
    const listen = (once: boolean) => (event: unknown, fn: unknown) => {
      if (typeof fn === 'function') {
        item.listeners.push({ event: String(event), fn: fn as Handler, once });
      }
      return self;
    };
    const unlisten = (event: unknown, fn?: unknown) => {
      for (const listener of item.listeners.filter((l) => l.event === String(event) && (fn === undefined || l.fn === fn))) {
        item.listeners.splice(item.listeners.indexOf(listener), 1);
      }
      return self;
    };
    const methods: Record<string, (...args: never[]) => unknown> = {
      setPosition: (x: number, y?: number) => {
        item.x = x;
        item.y = y ?? x;
        return self;
      },
      setX: (x: number) => {
        item.x = x;
        return self;
      },
      setY: (y: number) => {
        item.y = y;
        return self;
      },
      setOrigin: (x: number, y?: number) => {
        item.originX = x;
        item.originY = y ?? x;
        return self;
      },
      setSize: (width: number, height: number) => {
        item.baseWidth = width;
        item.baseHeight = height;
        return self;
      },
      setDisplaySize: (width: number, height: number) => {
        const size = unscaledSize(item);
        if (size.width > 0 && size.height > 0) {
          item.scaleX = width / size.width;
          item.scaleY = height / size.height;
        } else {
          item.baseWidth = width;
          item.baseHeight = height;
        }
        return self;
      },
      setScale: (x: number, y?: number) => {
        item.scaleX = x;
        item.scaleY = y ?? x;
        return self;
      },
      setFontSize: (size: string | number) => {
        item.fontSize = fontSizeOf(size);
        return self;
      },
      setStyle: (style: { fontSize?: string | number }) => {
        item.fontSize = style.fontSize === undefined ? item.fontSize : fontSizeOf(style.fontSize);
        return self;
      },
      setText: (value: unknown) => {
        item.text = Array.isArray(value) ? value.join('\n') : String(value ?? '');
        return self;
      },
      setTexture: (key: string) => {
        item.texture = key;
        if (item.firstTexture === FIGHTER_KEY) {
          textureCalls.push(key);
        }
        return self;
      },
      setStrokeStyle: (lineWidth?: number) => {
        item.strokeWidth = lineWidth ?? 1;
        return self;
      },
      setVisible: (visible: boolean) => {
        item.visible = visible;
        return self;
      },
      setInteractive: () => {
        item.interactive = true;
        return self;
      },
      disableInteractive: () => {
        item.interactive = false;
        return self;
      },
      removeInteractive: () => {
        item.interactive = false;
        return self;
      },
      on: listen(false),
      addListener: listen(false),
      once: listen(true),
      off: unlisten,
      removeListener: unlisten,
      removeAllListeners: (event?: unknown) => {
        for (const listener of item.listeners.filter((l) => event === undefined || l.event === String(event))) {
          item.listeners.splice(item.listeners.indexOf(listener), 1);
        }
        return self;
      },
    };
    const extra = new Map<PropertyKey, unknown>();
    const self: unknown = new Proxy(
      {},
      {
        get: (_target, property) => {
          switch (property) {
            case 'x':
            case 'y':
            case 'visible':
            case 'text':
            case 'originX':
            case 'originY':
            case 'scaleX':
            case 'scaleY':
              return item[property];
            case 'width':
              return unscaledSize(item).width;
            case 'height':
              return unscaledSize(item).height;
            case 'displayWidth':
              return unscaledSize(item).width * item.scaleX;
            case 'displayHeight':
              return unscaledSize(item).height * item.scaleY;
            case 'lineWidth':
              return item.strokeWidth;
            case 'isStroked':
              return item.strokeWidth > 0;
            case 'then':
              return undefined;
          }
          if (typeof property === 'string' && property in methods) {
            return methods[property];
          }
          if (extra.has(property)) {
            return extra.get(property);
          }
          return () => self;
        },
        set: (_target, property, value) => {
          switch (property) {
            case 'x':
            case 'y':
              item[property] = Number(value);
              return true;
            case 'visible':
              item.visible = Boolean(value);
              return true;
            case 'lineWidth':
              item.strokeWidth = Number(value);
              return true;
            case 'text':
              item.text = String(value);
              return true;
          }
          extra.set(property, value);
          return true;
        },
      },
    );
    item.self = self;
    items.push(item);
    return self;
  };

  const audioLoaded = (key: string): boolean => loaded.some((l) => l.kind === 'audio' && l.key === key);

  const addTimer = (config: { delay?: number; loop?: boolean; repeat?: number; callback?: Handler; callbackScope?: unknown; args?: unknown[] }) => {
    const delay = config.delay ?? 0;
    const repeatsLeft = config.loop === true || config.repeat === -1 ? Number.POSITIVE_INFINITY : (config.repeat ?? 0);
    const timer: Timer = {
      at: now + delay,
      delay,
      repeatsLeft,
      callback: config.callback ?? (() => undefined),
      scope: config.callbackScope,
      args: config.args ?? [],
      removed: false,
    };
    timers.push(timer);
    return {
      remove: () => {
        timer.removed = true;
      },
      destroy: () => {
        timer.removed = true;
      },
      paused: false,
      getProgress: () => 0,
    };
  };

  const sceneListeners: Item = {
    kind: 'other',
    firstTexture: '',
    texture: '',
    text: '',
    x: 0,
    y: 0,
    baseWidth: 0,
    baseHeight: 0,
    scaleX: 1,
    scaleY: 1,
    originX: 0,
    originY: 0,
    fontSize: 0,
    strokeWidth: 0,
    visible: false,
    interactive: false,
    listeners: [],
    self: undefined,
  };
  const evented = (target: Item) => ({
    on: (event: string, fn: Handler) => target.listeners.push({ event, fn, once: false }),
    once: (event: string, fn: Handler) => target.listeners.push({ event, fn, once: true }),
    off: (event: string, fn?: Handler) => {
      for (const listener of target.listeners.filter((l) => l.event === event && (fn === undefined || l.fn === fn))) {
        target.listeners.splice(target.listeners.indexOf(listener), 1);
      }
    },
  });
  const inputListeners: Item = { ...sceneListeners, listeners: [] };
  const scaleListeners: Item = { ...sceneListeners, listeners: [] };

  const scene = new TitleScene();
  Object.assign(scene, {
    scale: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT, ...evented(scaleListeners) },
    events: evented(sceneListeners),
    input: { enabled: true, setDefaultCursor: () => undefined, ...evented(inputListeners) },
    sound: {
      mute: mode === 'muted',
      locked: false,
      play: (key: string) => {
        plays.push(key);
        return true;
      },
      add: (key: string) => ({
        key,
        isPlaying: false,
        play: () => {
          plays.push(key);
          return true;
        },
        stop: () => true,
        destroy: () => undefined,
        on: () => undefined,
        once: () => undefined,
        off: () => undefined,
      }),
      stopAll: () => undefined,
      on: () => undefined,
      once: () => undefined,
      off: () => undefined,
    },
    add: new Proxy(
      {
        image: (x: number, y: number, key: string) => track('image', { x, y, texture: key, firstTexture: key }),
        text: (x: number, y: number, text: unknown, style?: { fontSize?: string | number }) =>
          track('text', { x, y, text: Array.isArray(text) ? text.join('\n') : String(text ?? ''), fontSize: fontSizeOf(style?.fontSize ?? 16) }),
        rectangle: (x = 0, y = 0, width = 128, height = 128) => track('rectangle', { x, y, baseWidth: width, baseHeight: height }),
      },
      {
        get: (target, property) =>
          property in target ? Reflect.get(target, property) : (x?: number, y?: number) => track('other', { x: x ?? 0, y: y ?? 0, visible: false }),
      },
    ),
    load: {
      image: (key: string) => {
        loaded.push({ kind: 'image', key, config: undefined });
      },
      svg: (key: string, _url: unknown, config?: unknown) => {
        loaded.push({ kind: 'svg', key, config });
      },
      audio: (key: string) => {
        loaded.push({ kind: 'audio', key, config: undefined });
      },
    },
    cache: {
      audio: {
        exists: (key: string) => audioLoaded(key),
        has: (key: string) => audioLoaded(key),
        get: (key: string) => (audioLoaded(key) ? {} : undefined),
      },
    },
    time: {
      get now(): number {
        return now;
      },
      addEvent: addTimer,
      delayedCall: (delay: number, callback: Handler, args?: unknown[], callbackScope?: unknown) =>
        addTimer({ delay, callback, args, callbackScope }),
      removeEvent: (handle: { remove: () => void }) => handle.remove(),
      removeAllEvents: () => {
        for (const timer of timers) {
          timer.removed = true;
        }
      },
    },
    scene: {
      start: (key: string) => {
        starts.push({ at: now, key });
        shutdownPending = true;
      },
    },
  });
  scene.preload();
  scene.create();

  const boxOf = (item: Item): Box => {
    const size = unscaledSize(item);
    const width = size.width * item.scaleX;
    const height = size.height * item.scaleY;
    const left = item.x - item.originX * width;
    const top = item.y - item.originY * height;
    return { left, top, right: left + width, bottom: top + height };
  };
  const centreOf = (item: Item): { x: number; y: number } => {
    const box = boxOf(item);
    return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  };
  const contains = (box: Box, point: { x: number; y: number }): boolean =>
    point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom;
  const textItem = (text: string): Item | undefined => items.find((i) => i.kind === 'text' && i.visible && i.text === text);
  const fighter = items.find((i) => i.kind === 'image' && i.firstTexture === FIGHTER_KEY);

  const press = (target: Item, point: { x: number; y: number }): void => {
    const pointer = { x: point.x, y: point.y, worldX: point.x, worldY: point.y, button: 0, isDown: true, leftButtonDown: () => true };
    const box = boxOf(target);
    const domEvent = { stopPropagation: () => undefined };
    emit(target, 'pointerdown', pointer, point.x - box.left, point.y - box.top, domEvent);
    emit(inputListeners, 'gameobjectdown', pointer, target.self, domEvent);
    emit(inputListeners, 'pointerdown', pointer, [target.self]);
    emit(inputListeners, 'pointerup', pointer, [target.self]);
    emit(target, 'pointerup', pointer, point.x - box.left, point.y - box.top, domEvent);
    emit(inputListeners, 'gameobjectup', pointer, target.self, domEvent);
  };

  return {
    loaded,
    plays,
    starts,
    textureCalls,
    now: () => now,
    shownTexts: () => items.filter((i) => i.kind === 'text' && i.visible).map((i) => i.text),
    textShown: (text) => textItem(text) !== undefined,
    languageNamesLeftToRight: () =>
      items
        .filter((i) => i.kind === 'text' && i.visible && CODES.some((code) => NAME[code] === i.text))
        .sort((a, b) => centreOf(a).x - centreOf(b).x)
        .map((i) => i.text),
    framed: () =>
      CODES.map((code) => textItem(NAME[code]))
        .filter((label): label is Item => label !== undefined)
        .filter((label) =>
          items.some((i) => i.kind === 'rectangle' && i.visible && i.strokeWidth >= FRAME_MIN_WIDTH && contains(boxOf(i), centreOf(label))),
        )
        .map((label) => label.text),
    textBox: (text) => {
      const item = textItem(text);
      return item === undefined ? undefined : boxOf(item);
    },
    imageBox: (key) => {
      const item = items.find((i) => i.kind === 'image' && i.texture === key);
      return item === undefined ? undefined : boxOf(item);
    },
    tapText: (text) => {
      if (stopped) {
        return;
      }
      const label = textItem(text);
      expect(label, `the text "${text}" is shown`).toBeDefined();
      if (label === undefined) {
        return;
      }
      const point = centreOf(label);
      const hits = items.filter((i) => i.interactive && i.visible && contains(boxOf(i), point));
      const top = hits[hits.length - 1];
      if (top !== undefined) {
        press(top, point);
      }
    },
    tapFighter: () => {
      if (stopped || fighter === undefined || !fighter.interactive) {
        return;
      }
      press(fighter, centreOf(fighter));
    },
    advance: (ms) => {
      const end = now + ms;
      while (now < end && !stopped) {
        now = Math.min(now + FRAME_MS, end);
        for (;;) {
          const due = timers.filter((t) => !t.removed && t.at <= now).sort((a, b) => a.at - b.at)[0];
          if (due === undefined) {
            break;
          }
          if (due.repeatsLeft > 0) {
            due.repeatsLeft -= 1;
            due.at += due.delay;
          } else {
            due.removed = true;
          }
          due.callback.apply(due.scope, due.args);
        }
        if (shutdownPending) {
          stopped = true;
          emit(sceneListeners, 'shutdown');
          for (const timer of timers) {
            timer.removed = true;
          }
        }
      }
    },
  };
}

function deviceWith(saved?: string): DeviceStorage {
  const storage = new DeviceStorage();
  if (saved !== undefined) {
    storage.setItem(LANGUAGE_KEY, saved);
  }
  vi.stubGlobal('localStorage', storage);
  return storage;
}

function blankPage(): Page {
  const page: Page = { documentElement: { lang: '' }, title: '' };
  vi.stubGlobal('document', page);
  return page;
}

async function recordedPhraseMs(code: Code): Promise<number> {
  expect(TRAINER_WELCOME[code].url, `the ${code} greeting is a WAV of the game sounds`).toMatch(/^\/src\/assets\/sounds\/.+\.wav$/);
  const module: unknown = await import(/* @vite-ignore */ `${TRAINER_WELCOME[code].url}?inline`);
  if (typeof module !== 'object' || module === null || !('default' in module) || typeof module.default !== 'string') {
    throw new Error(`the ${code} greeting does not load as an inline asset`);
  }
  const dataUrl = module.default;
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(WAV_DATA_URL_SEPARATOR) + WAV_DATA_URL_SEPARATOR.length)), (char) =>
    char.charCodeAt(0),
  );
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number): string => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  let bytesPerSecond = 0;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const size = view.getUint32(offset + 4, true);
    if (tag(offset) === 'fmt ') {
      bytesPerSecond = view.getUint32(offset + 16, true);
    }
    if (tag(offset) === 'data' && bytesPerSecond > 0) {
      return (Math.min(size, bytes.length - offset - 8) * 1000) / bytesPerSecond;
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error(`the ${code} greeting has no fmt chunk followed by a data chunk`);
}

describe('TitleScene language choice', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', async () => new Response(`${BUILD}\n`));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows four language buttons above the logo, left to right Georgian, Russian, Ukrainian, English, each named in its own language', () => {
    deviceWith();
    blankPage();

    const fake = startScene();

    expect(fake.languageNamesLeftToRight()).toEqual([NAME.ka, NAME.ru, NAME.uk, NAME.en]);
    const logoTop = fake.imageBox(LOGO_KEY)?.top ?? Number.NaN;
    for (const code of CODES) {
      expect(fake.textBox(NAME[code])?.bottom, `${NAME[code]} is above the logo`).toBeLessThanOrEqual(logoTop);
    }
  });

  it('marks Georgian as chosen and shows the Georgian subtitle on a first launch', () => {
    deviceWith();
    blankPage();

    const fake = startScene();

    expect(fake.framed(), 'framed language buttons').toEqual([NAME.ka]);
    expect(fake.textShown(SUBTITLE.ka), `the subtitle "${SUBTITLE.ka}" is shown; texts: ${fake.shownTexts().join(' | ')}`).toBe(true);
  });

  it('marks Ukrainian as chosen and shows the Ukrainian subtitle and tab title at once on a tap on Українська', () => {
    deviceWith();
    const page = blankPage();
    const fake = startScene();

    fake.tapText(NAME.uk);

    expect(fake.framed(), 'framed language buttons').toEqual([NAME.uk]);
    expect(fake.textShown(SUBTITLE.uk), `the subtitle "${SUBTITLE.uk}" is shown; texts: ${fake.shownTexts().join(' | ')}`).toBe(true);
    expect(fake.textShown(SUBTITLE.ka), 'the Georgian subtitle is gone').toBe(false);
    expect(page.title, 'tab title').toBe(PAGE_TITLE.uk);
  });

  it('keeps only the last of several tapped languages chosen, with its subtitle', () => {
    deviceWith();
    const page = blankPage();
    const fake = startScene();

    for (const code of ['en', 'uk', 'ka', 'ru'] as const) {
      fake.tapText(NAME[code]);
    }

    expect(fake.framed(), 'framed language buttons').toEqual([NAME.ru]);
    expect(
      CODES.filter((code) => fake.textShown(SUBTITLE[code])),
      'shown subtitles',
    ).toEqual(['ru']);
    expect(page.title, 'tab title').toBe(PAGE_TITLE.ru);
  });

  it('sets the page language mark and the tab title of the tapped language', () => {
    deviceWith();
    const page = blankPage();
    const fake = startScene();

    fake.tapText(NAME.en);

    expect({ lang: page.documentElement.lang, title: page.title }).toEqual({ lang: 'en', title: PAGE_TITLE.en });
  });

  it('opens with the language saved on this device chosen, and its subtitle', () => {
    deviceWith('uk');
    blankPage();

    const fake = startScene();

    expect(fake.framed(), 'framed language buttons').toEqual([NAME.uk]);
    expect(fake.textShown(SUBTITLE.uk), `the subtitle "${SUBTITLE.uk}" is shown; texts: ${fake.shownTexts().join(' | ')}`).toBe(true);
  });

  it('remembers a tapped language: the next opening of the game shows it chosen', () => {
    const storage = deviceWith();
    blankPage();
    startScene().tapText(NAME.en);

    vi.stubGlobal('localStorage', storage);
    const reopened = startScene();

    expect(storage.getItem(LANGUAGE_KEY), 'the saved language').toBe('en');
    expect(reopened.framed(), 'framed language buttons after a reload').toEqual([NAME.en]);
  });

  it('opens in Georgian when the saved language is not one of the four', () => {
    deviceWith('de');
    blankPage();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const fake = startScene();

    expect(fake.framed(), 'framed language buttons').toEqual([NAME.ka]);
    expect(fake.textShown(SUBTITLE.ka), `the subtitle "${SUBTITLE.ka}" is shown; texts: ${fake.shownTexts().join(' | ')}`).toBe(true);
  });

  it('loads the greetings of all four languages before it draws', () => {
    deviceWith();
    blankPage();

    const fake = startScene();

    expect(
      fake.loaded.filter((l) => l.kind === 'audio').map((l) => l.key),
      'loaded sounds',
    ).toEqual(expect.arrayContaining(CODES.map((code) => WELCOME_KEY[code])));
  });

  it('plays the Ukrainian greeting once when Ukrainian is chosen and the fighter is tapped', () => {
    deviceWith('uk');
    blankPage();
    const fake = startScene();

    fake.tapFighter();
    fake.advance(WAIT_AFTER_TAP_MS);

    expect(fake.plays).toEqual([WELCOME_KEY.uk]);
  });

  it('plays the English greeting after a switch to English right before the tap on the fighter', () => {
    deviceWith();
    blankPage();
    const fake = startScene();

    fake.tapText(NAME.en);
    fake.tapFighter();
    fake.advance(WAIT_AFTER_TAP_MS);

    expect(fake.plays).toEqual([WELCOME_KEY.en]);
  });

  it('keeps the intro screen until the Georgian phrase has played, then opens the character setup screen within a second, sound muted', async () => {
    const phraseMs = await recordedPhraseMs('ka');
    deviceWith();
    blankPage();
    const fake = startScene('muted');

    fake.tapFighter();
    const tappedAt = fake.now();
    fake.advance(Math.ceil(phraseMs) - 1);

    expect(fake.starts, 'no change of screen while the phrase plays').toEqual([]);

    fake.advance(SWITCH_GRACE_MS + 1);

    expect(
      fake.starts.map((s) => s.key),
      'screen changes',
    ).toEqual([CHARACTER_SETUP_KEY]);
    expect(fake.starts[0]?.at ?? Number.NaN, 'the screen changes within a second of the phrase end').toBeLessThanOrEqual(
      tappedAt + phraseMs + SWITCH_GRACE_MS,
    );
  });

  it('starts no greeting, moves no arm and opens no screen on taps on the language buttons', () => {
    deviceWith();
    blankPage();
    const fake = startScene();

    for (const code of CODES) {
      expect(fake.textShown(NAME[code]), `the button ${NAME[code]} is shown`).toBe(true);
      fake.tapText(NAME[code]);
      fake.advance(WAIT_AFTER_TAP_MS);
    }

    expect(fake.plays, 'no greeting').toEqual([]);
    expect(fake.textureCalls, 'no arm movement').toEqual([]);
    expect(fake.starts, 'no change of screen').toEqual([]);
  });

  it('changes nothing on a tap on a language button during the greeting', () => {
    const storage = deviceWith();
    const page = blankPage();
    const fake = startScene();
    expect(fake.textShown(NAME.en), `the button ${NAME.en} is shown`).toBe(true);

    fake.tapFighter();
    fake.advance(FRAME_MS);
    fake.tapText(NAME.en);
    fake.advance(WAIT_AFTER_TAP_MS);

    expect(fake.plays, 'only the Georgian greeting plays').toEqual([WELCOME_KEY.ka]);
    expect(fake.framed(), 'framed language buttons').toEqual([NAME.ka]);
    expect(fake.textShown(SUBTITLE.ka), 'the Georgian subtitle stays').toBe(true);
    expect(storage.getItem(LANGUAGE_KEY), 'the saved language').not.toBe('en');
    expect(page.documentElement.lang, 'page language mark').not.toBe('en');
    expect(
      fake.starts.map((s) => s.key),
      'screen changes',
    ).toEqual([CHARACTER_SETUP_KEY]);
  });
});
