import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadGameSettings, saveGameSettings } from './game-settings';
import { TEXTS } from './texts';
import { GameSettingsScene } from './scenes/game-settings';
import { CHARACTER_REGISTRY_KEY, type Character } from './character';
import { GAME_CLOCK_KEY, type GameClock } from './game-clock';
import { nativeHud } from './test-support/native-hud';
import { CharacterSetupScene } from './scenes/character-setup';
import { ClockScene } from './scenes/clock';
import { pushUpButtonPlace } from './scenes/club';
import { DISH_PICTURES } from './scenes/mcdonalds-dishes';
import { menuLayout } from './scenes/mcdonalds-menu';
import { buttonLayout, handPlace, TrainingScene } from './scenes/training';
import type { GameSession } from './meet/meeting';
import { clockStripHeight } from './scenes/clock-place';
import { addRoster, rosterLayout } from './scenes/online-roster';
import type { Rect } from './scenes/settings-backdrop';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) {} },
}));

describe('game-settings', () => {
const SETTINGS = 'gladius.settings';
const CHARACTER = 'gladius.character';
const LANGUAGE = 'gladius.language';
let stored: Map<string, string>;

beforeEach(() => {
  stored = new Map([[CHARACTER, '{"name":"Nika","age":8}'], [LANGUAGE, 'uk']]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('TECH-138 saved audio choices', () => {
  it('defaults both channels on for a new player', () => {
    expect(loadGameSettings()).toEqual({ musicEnabled: true, sfxEnabled: true });
  });

  it('round trips all four channel choices without touching character or language', () => {
    for (const musicEnabled of [true, false]) {
      for (const sfxEnabled of [true, false]) {
        saveGameSettings({ musicEnabled, sfxEnabled });
        expect(stored.get(SETTINGS), 'a separate settings record').toBeDefined();
        expect(loadGameSettings()).toEqual({ musicEnabled, sfxEnabled });
        expect(stored.get(CHARACTER)).toBe('{"name":"Nika","age":8}');
        expect(stored.get(LANGUAGE)).toBe('uk');
      }
    }
  });

  it('rejects corrupt records and defaults invalid fields independently', () => {
    for (const raw of ['{broken', 'null', '[]', '42', '{"musicEnabled":"false","sfxEnabled":0}']) {
      stored.set(SETTINGS, raw);
      expect(loadGameSettings(), raw).toEqual({ musicEnabled: true, sfxEnabled: true });
    }
    stored.set(SETTINGS, '{"musicEnabled":false,"sfxEnabled":"false","extra":true}');
    expect(loadGameSettings()).toEqual({ musicEnabled: false, sfxEnabled: true });
    stored.set(SETTINGS, '{"sfxEnabled":false}');
    expect(loadGameSettings()).toEqual({ musicEnabled: true, sfxEnabled: false });
  });

  it('uses playable defaults when storage access is denied', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new DOMException('Denied', 'SecurityError'); },
      setItem: () => { throw new DOMException('Full', 'QuotaExceededError'); },
    });
    expect(() => saveGameSettings({ musicEnabled: false, sfxEnabled: true })).not.toThrow();
    expect(loadGameSettings()).toEqual({ musicEnabled: true, sfxEnabled: true });
  });
});

describe('TECH-138 settings vocabulary', () => {
  it('provides independent channel labels and return text in English', () => {
    expect(TEXTS.en).toMatchObject({
      gameSettings: expect.stringMatching(/\S/), music: expect.stringMatching(/\S/),
      soundEffects: expect.stringMatching(/\S/), on: expect.stringMatching(/\S/),
      off: expect.stringMatching(/\S/), back: expect.stringMatching(/\S/),
    });
  });

  it('provides settings vocabulary in Georgian Russian and Ukrainian without an English fallback', () => {
    for (const language of ['ka', 'ru', 'uk'] as const) {
      expect(TEXTS[language], language).toMatchObject({
        gameSettings: expect.stringMatching(/[^\x00-\x7f]/), music: expect.stringMatching(/[^\x00-\x7f]/),
        soundEffects: expect.stringMatching(/[^\x00-\x7f]/), on: expect.stringMatching(/\S/),
        off: expect.stringMatching(/\S/), back: expect.stringMatching(/[^\x00-\x7f]/),
      });
    }
  });
});
});

describe('game-settings', () => {
type Button = { tap: () => void };
type Words = { text: string };
type Handler = () => void;

function fluent<T extends object>(target: T): T {
  const proxy: T = new Proxy(target, {
    get: (own, key) => key in own ? Reflect.get(own, key) : () => proxy,
  });
  return proxy;
}

function screen(): {
  open: () => void;
  buttons: Button[];
  words: Words[];
  apply: ReturnType<typeof vi.fn>;
  lifecycle: string[];
} {
  const scene = new GameSettingsScene();
  const buttons: Button[] = [];
  const words: Words[] = [];
  const lifecycle: string[] = [];
  const apply = vi.fn();
  let shutdown: Handler | undefined;
  Object.assign(scene, {
    registry: { get: (key: string) => key === 'game-audio' ? { applySettings: apply } : undefined },
    scene: {
      wake: (key: string) => lifecycle.push(`wake:${key}`),
      stop: () => lifecycle.push('stop:game-settings'),
    },
    scale: { width: 1180, height: 820, on: vi.fn(), off: vi.fn() },
    events: { once: (event: string, handler: Handler) => { if (event === 'shutdown') shutdown = handler; } },
    add: {
      container: () => fluent({}),
      graphics: () => fluent({}),
      text: (_x: number, _y: number, text: string) => {
        const shown = { text };
        words.push(shown);
        const label = fluent({ width: 100, setText: (value: string) => { shown.text = value; return label; } });
        return label;
      },
      rectangle: () => {
        const button: Button = { tap: () => { throw new Error('button has no handler'); } };
        buttons.push(button);
        const hit = fluent({ on: (event: string, handler: Handler) => { if (event === 'pointerdown') button.tap = handler; return hit; } });
        return hit;
      },
    },
  });
  return {
    buttons, words, apply, lifecycle,
    open: () => {
      shutdown?.();
      buttons.length = 0;
      words.length = 0;
      scene.create();
    },
  };
}

describe('game settings controls', () => {
  let stored: Map<string, string>;

  beforeEach(() => {
    stored = new Map([['gladius.language', 'en'], ['gladius.character', '{"name":"Nika"}']]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
  });

  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('applies each actual switch without changing the other channel', () => {
    const game = screen();
    game.open();

    game.buttons[0]?.tap();
    expect(game.apply).toHaveBeenLastCalledWith({ musicEnabled: false, sfxEnabled: true });
    expect(game.words.map(({ text }) => text)).toEqual(['Game settings', 'Music', 'Off', 'Sound effects', 'On', 'Back', 'Online players']);
    game.buttons[1]?.tap();
    expect(game.apply).toHaveBeenLastCalledWith({ musicEnabled: false, sfxEnabled: false });
    expect(JSON.parse(stored.get('gladius.settings') ?? '{}')).toEqual({ musicEnabled: false, sfxEnabled: false });
    expect(stored.get('gladius.character')).toBe('{"name":"Nika"}');
    expect(stored.get('gladius.language')).toBe('en');
  });

  it('retains runtime choices on later visits when storage refuses writes', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => key === 'gladius.language' ? 'en' : null,
      setItem: () => { throw new DOMException('Unavailable', 'QuotaExceededError'); },
    });
    const game = screen();
    game.open();
    game.buttons[0]?.tap();

    game.open();

    expect(game.words.map(({ text }) => text)).toEqual(['Game settings', 'Music', 'Off', 'Sound effects', 'On', 'Back', 'Online players']);
    game.buttons[1]?.tap();
    expect(game.apply).toHaveBeenLastCalledWith({ musicEnabled: false, sfxEnabled: false });
  });

  it('wakes the retained training scene and stops only settings on Back', () => {
    const game = screen();
    game.open();

    game.buttons[2]?.tap();

    expect(game.lifecycle).toEqual(['wake:training', 'stop:game-settings']);
  });
});
});

describe('game-settings', () => {
type Size = { readonly width: number; readonly height: number; readonly clockStrip: number };
type Drawn = {
  kind: 'rectangle' | 'text'; text: string; x: number; y: number; width: number; height: number;
  originX: number; originY: number; fontSize: number; stroke: number; interactive: boolean; visible: boolean; parent?: Group;
};
type Group = { x: number; y: number; scaleX: number; scaleY: number };
type Resize = (size: { width: number; height: number }) => void;
const PHONE: Size = { width: 320, height: 480, clockStrip: 30 };
const LANDSCAPE_PHONE: Size = { width: 844, height: 390, clockStrip: 32.75 };
const IPAD: Size = { width: 1180, height: 820, clockStrip: 50 };
const PORTRAIT_IPAD: Size = { width: 820, height: 1180, clockStrip: 45.875 };
const DESKTOP: Size = { width: 1920, height: 1080, clockStrip: 50 };
const WINDOWS = [PHONE, LANDSCAPE_PHONE, IPAD, PORTRAIT_IPAD, DESKTOP];

function fluent<T extends object>(target: T): T {
  const self: T = new Proxy(target, { get: (own, key) => key in own || key === 'then' ? Reflect.get(own, key) : () => self });
  return self;
}

function settingsAt(size: Size, language: keyof typeof TEXTS) {
  const scene = new GameSettingsScene();
  const nodes: Drawn[] = [];
  const resizing = new Set<Resize>();
  let shutdown: (() => void) | undefined;
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? language : null, setItem: () => undefined });
  const draw = (kind: Drawn['kind'], x: number, y: number, width: number, height: number, text = '', fontSize = 28) => {
    const node: Drawn = { kind, x, y, width, height, text, fontSize, originX: 0.5, originY: 0.5, stroke: 0, interactive: false, visible: true };
    nodes.push(node);
    const set = (changes: Partial<Drawn>): object => Object.assign(node, changes) && object;
    const words = (text: string, fontSize: number): object => set({ text, fontSize, width: [...text].length * fontSize * 0.62, height: fontSize * 1.25 });
    const object: object = fluent(Object.assign(node, {
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setPosition: (x: number, y: number) => set({ x, y }),
      setInteractive: () => set({ interactive: true }),
      setStrokeStyle: (stroke: number) => set({ stroke }),
      setFontSize: (fontSize: string | number) => words(node.text, Number.parseFloat(String(fontSize))),
      setText: (text: string) => words(text, node.fontSize),
      setVisible: (visible: boolean) => set({ visible }),
      destroy: () => set({ visible: false, interactive: false }),
    }));
    if (kind === 'text') words(text, fontSize);
    return object;
  };
  const scale = {
    width: size.width, height: size.height,
    on: (event: string, listener: Resize) => { if (event === 'resize') resizing.add(listener); },
    off: (event: string, listener: Resize) => { if (event === 'resize') resizing.delete(listener); },
  };
  Object.assign(scene, {
    scale, registry: { get: () => undefined }, scene: { wake: () => undefined, stop: () => undefined },
    events: { once: (event: string, listener: () => void) => { if (event === 'shutdown') shutdown = listener; } },
    add: {
      container: (x: number, y: number) => {
        const group: Group = { x, y, scaleX: 1, scaleY: 1 };
        const object: object = fluent(Object.assign(group, {
          add: (children: Drawn | readonly Drawn[]) => {
            for (const child of Array.isArray(children) ? children : [children]) child.parent = group;
            return object;
          },
          setPosition: (x: number, y: number) => Object.assign(group, { x, y }) && object,
          setScale: (scaleX: number, scaleY = scaleX) => Object.assign(group, { scaleX, scaleY }) && object,
        }));
        return object;
      },
      rectangle: (x: number, y: number, width: number, height: number) => draw('rectangle', x, y, width, height),
      graphics: () => fluent({}),
      text: (x: number, y: number, text: string, style?: { fontSize?: string }) => draw('text', x, y, 0, 0, text, Number.parseFloat(style?.fontSize ?? '28')),
    },
  });
  scene.create();
  return {
    nodes: () => nodes.filter(({ visible }) => visible),
    resize: (size: Size) => { Object.assign(scale, { width: size.width, height: size.height }); for (const listener of resizing) listener(size); },
    listeners: () => resizing.size,
    shutdown: () => shutdown?.(),
  };
}

function bounds(node: Drawn) {
  const parent = node.parent ?? expect.fail('settings content must belong to its transformed column');
  const left = parent.x + parent.scaleX * (node.x - node.originX * node.width - node.stroke / 2);
  const top = parent.y + parent.scaleY * (node.y - node.originY * node.height - node.stroke / 2);
  return {
    left, top,
    right: left + parent.scaleX * (node.width + node.stroke),
    bottom: top + parent.scaleY * (node.height + node.stroke),
  };
}

function expectContained(nodes: readonly Drawn[], size: Size): void {
  const controls = nodes.filter(({ interactive }) => interactive);
  expect(controls, 'two channel switches, Online players and Back').toHaveLength(4);
  for (const node of nodes) {
    const box = bounds(node);
    expect(Object.values(box).every(Number.isFinite), `${size.width}x${size.height}: finite ${node.text || node.kind} bounds`).toBe(true);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(size.width);
    expect(box.top, 'clear of the independently specified clock strip').toBeGreaterThanOrEqual(size.clockStrip);
    expect(box.bottom).toBeLessThanOrEqual(size.height);
    expect(box.right - box.left).toBeGreaterThan(0);
    expect(box.bottom - box.top).toBeGreaterThan(0);
  }
  for (const [index, control] of controls.entries()) {
    const first = bounds(control);
    for (const other of controls.slice(index + 1)) {
      const second = bounds(other);
      expect(first.right <= second.left || second.right <= first.left || first.bottom <= second.top || second.bottom <= first.top, 'controls do not overlap').toBe(true);
    }
  }
}

afterEach(() => vi.unstubAllGlobals());

describe('TECH-138 settings geometry contracts', () => {
  it('keeps translated settings inside phone iPad and desktop bounds below the clock', () => {
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      for (const size of WINDOWS) {
        const game = settingsAt(size, language);
        const texts = TEXTS[language];
        expect(game.nodes().filter(({ kind }) => kind === 'text').map(({ text }) => text)).toEqual([
          texts.gameSettings, texts.music, texts.on, texts.soundEffects, texts.on, texts.back, texts.online.title,
        ]);
        expectContained(game.nodes(), size);
        game.shutdown();
      }
    }
  });

  it('recomputes transformed bounds after phone rotation and iPad resize then removes its resize listener', () => {
    const game = settingsAt(DESKTOP, 'uk');
    expectContained(game.nodes(), DESKTOP);
    expect(game.listeners()).toBe(1);
    for (const size of [PHONE, LANDSCAPE_PHONE, PORTRAIT_IPAD, IPAD, DESKTOP]) {
      game.resize(size);
      expectContained(game.nodes(), size);
    }
    game.shutdown();
    expect(game.listeners()).toBe(0);
  });
});
});

describe('settings-continuity', () => {
const SIZE = { width: 1180, height: 820 };
const PLAYER: Character = { gender: 'boy', age: 10, name: 'Nika', pet: 'cat', petName: 'Cat', belt: 'white', kimono: 'blue', floor: 3 };
const FINGER = { id: 1, isDown: true };
type Handler = (...args: unknown[]) => void;
type Field = { value: string; style: object; blur: () => void; addEventListener: (event: string, callback: Handler) => void; fire: () => void };
type Node = {
  kind: string; key: string; text: string; x: number; y: number; width: number; height: number;
  originX: number; originY: number; visible: boolean; interactive: boolean; depth: number;
  handlers: Map<string, Handler[]>;
};
type RoomData = Parameters<TrainingScene['create']>[0];

function fluent<T extends object>(target: T): T {
  const proxy: T = new Proxy(target, { get: (own, key) => key in own || key === 'then' ? Reflect.get(own, key) : () => proxy });
  return proxy;
}

function runningGame(data: RoomData) {
  const training = new TrainingScene();
  const setup = new CharacterSetupScene();
  const settings = new GameSettingsScene();
  const registry = new Map<string, unknown>([[CHARACTER_REGISTRY_KEY, PLAYER]]);
  const scenes = new Map<string, TrainingScene | CharacterSetupScene | GameSettingsScene>([
    ['training', training], ['character-setup', setup], ['game-settings', settings],
  ]);
  const states = new Map<string, { nodes: Node[]; fields: Field[]; events: Map<string, Handler[]>; active: boolean }>();
  let current = 'training';
  let now = 0;
  let next: (() => void) | undefined;
  let updateHud = (): void => undefined;
  const transitions: string[] = [];
  const state = (key: string) => states.get(key) ?? expect.fail(`missing scene ${key}`);
  const shown = (key = current): Node[] => state(key).nodes.filter(({ visible }) => visible).sort((a, b) => a.depth - b.depth);
  const objects = (key: string) => {
    const draw = (kind: string, x = 0, y = 0, width = 1, height = 1, content = '') => {
      const node: Node = {
        kind, key: kind === 'image' ? content : '', text: kind === 'text' ? content : '',
        x, y, width, height, originX: 0.5, originY: 0.5, visible: true, interactive: false, depth: 0, handlers: new Map(),
      };
      state(key).nodes.push(node);
      Object.defineProperties(node, {
        displayWidth: { get: () => node.width },
        displayHeight: { get: () => node.height },
      });
      const set = (changes: Partial<Node>) => Object.assign(node, changes) && object;
      const object: object = fluent(Object.assign(node, {
        setPosition: (x: number, y: number) => set({ x, y }),
        setX: (x: number) => set({ x }), setY: (y: number) => set({ y }),
        setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
        setSize: (width: number, height: number) => set({ width, height }),
        setDisplaySize: (width: number, height: number) => set({ width, height }),
        setVisible: (visible: boolean) => set({ visible }),
        setTexture: (key: string) => set({ key }), setText: (text: string) => set({ text }),
        setInteractive: () => set({ interactive: true }), disableInteractive: () => set({ interactive: false }),
        setDepth: (depth: number) => set({ depth }),
        destroy: () => set({ visible: false, interactive: false }),
        on: (event: string, callback: Handler) => { node.handlers.set(event, [...(node.handlers.get(event) ?? []), callback]); return object; },
      }));
      return object;
    };
    return {
      image: (x: number, y: number, key: string) => draw('image', x, y, 1, 1, key),
      text: (x: number, y: number, text: string) => draw('text', x, y, 100, 20, text),
      circle: (x = 0, y = 0, radius = 1) => draw('circle', x, y, radius * 2, radius * 2),
      rectangle: (x = 0, y = 0, width = 1, height = 1) => draw('rectangle', x, y, width, height),
      triangle: () => draw('triangle'), graphics: () => draw('graphics'), container: () => fluent({}),
      dom: (_x: number, _y: number, field: Field) => { state(key).fields.push(field); return fluent({}); },
    };
  };
  const registryApi = { get: (key: string) => registry.get(key), set: (key: string, value: unknown) => registry.set(key, value), has: (key: string) => registry.has(key) };
  const emit = (key: string, event: string) => { for (const callback of [...(state(key).events.get(event) ?? [])]) callback(); };
  const stop = (key: string) => { emit(key, 'shutdown'); states.delete(key); };
  const open = (key: string, roomData?: RoomData & { resumeTraining?: boolean }) => {
    const scene = scenes.get(key) ?? expect.fail(`unknown scene ${key}`);
    states.set(key, { nodes: [], fields: [], events: new Map(), active: true });
    current = key;
    const events = state(key).events;
    Object.assign(scene, {
      add: objects(key), registry: registryApi,
      scale: fluent({ ...SIZE }), input: fluent({}), tweens: fluent({}), load: fluent({}),
      cameras: { main: { setBackgroundColor: vi.fn().mockReturnThis() } },
      cache: { audio: { exists: () => false } }, sound: fluent({}),
      events: {
        on: (event: string, callback: Handler) => events.set(event, [...(events.get(event) ?? []), callback]),
        once: (event: string, callback: Handler) => {
          const once = () => { events.set(event, (events.get(event) ?? []).filter((other) => other !== once)); callback(); };
          events.set(event, [...(events.get(event) ?? []), once]);
        },
        off: (event: string, callback: Handler) => events.set(event, (events.get(event) ?? []).filter((other) => other !== callback)),
      },
      scene: {
        sleep: () => { state(key).active = false; transitions.push(`sleep:${key}`); },
        launch: (other: string, nextData?: { resumeTraining?: boolean }) => { next = () => open(other, nextData); },
        wake: (other: string) => { next = () => { state(other).active = true; current = other; emit(other, 'wake'); }; },
        stop: () => stop(key),
        start: (other: string, nextData?: RoomData) => { transitions.push(`start:${other}`); next = () => { stop(key); open(other, nextData); }; },
        restart: (nextData?: RoomData) => { transitions.push('restart:training'); next = () => { stop(key); open(key, nextData); }; },
      },
    });
    if (scene === training) {
      const hud = nativeHud(training);
      Object.assign(training, { scene: hud.plugin });
      updateHud = hud.update;
    }
    if ('preload' in scene) scene.preload();
    if (scene instanceof TrainingScene) scene.create(roomData);
    else if (scene instanceof CharacterSetupScene) scene.create(roomData);
    else scene.create();
  };
  const flush = () => { const action = next; next = undefined; action?.(); };
  states.set('clock', { nodes: [], fields: [], events: new Map(), active: true });
  const clockScene = new ClockScene();
  Object.assign(clockScene, {
    add: objects('clock'), registry: registryApi, scale: fluent({ ...SIZE }),
    scene: { isActive: (key: string) => states.get(key)?.active === true },
  });
  clockScene.create();
  open('training', data);
  const fire = (node: Node, event = 'pointerdown') => { for (const callback of node.handlers.get(event) ?? []) callback(FINGER, 0, 0, { stopPropagation: () => undefined }); flush(); };
  const at = (x: number, y: number) => shown().filter((node) => node.interactive &&
    Math.abs(x - node.x) <= node.width / 2 && Math.abs(y - node.y) <= node.height / 2).at(-1) ?? expect.fail(`no control at ${x},${y}`);
  const tap = ({ x, y }: { x: number; y: number }) => fire(at(x, y));
  const button = (name: keyof ReturnType<typeof buttonLayout>) => at(buttonLayout(SIZE.width, SIZE.height)[name].x, buttonLayout(SIZE.width, SIZE.height)[name].y);
  const run = (ms: number) => {
    for (let elapsed = 0; elapsed < ms;) {
      const delta = Math.min(16, ms - elapsed);
      now += delta; elapsed += delta;
      clockScene.update(now, delta);
      if (state('training').active) training.update(now, delta);
      updateHud();
      flush();
    }
  };
  const tapText = (text: string) => {
    const node = shown().find((node) => node.kind === 'text' && node.text === text) ?? expect.fail(`no text ${text}`);
    tap(node);
  };
  return {
    run, tap, tapText, transitions,
    current: () => current,
    clock: registry.get(GAME_CLOCK_KEY) as GameClock,
    character: () => registry.get(CHARACTER_REGISTRY_KEY),
    words: () => shown().filter(({ kind }) => kind === 'text').map(({ text }) => text),
    pictures: (key: string) => shown().filter((node) => node.kind === 'image' && node.key === key),
    settings: (kind: 'settings' | 'gameSettings') => fire(button(kind)),
    field: (index: number, value: string) => {
      const field = state(current).fields[index] ?? expect.fail(`no field ${index}`);
      field.value = value; field.fire();
    },
    use: (part: Parameters<typeof handPlace>[0]) => {
      const hand = handPlace(part, SIZE.width, SIZE.height);
      for (let frame = 0; frame < 300; frame += 1) {
        if (shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - hand.x, node.y - hand.y) < 1)) { tap(hand); return; }
        const body = shown().find(({ key }) => /^room-(boy|girl)(-moving-(front|side))?$/.test(key)) ?? expect.fail('no moving body');
        const arrow = button(body.x + body.width / 2 < hand.x ? 'right' : 'left');
        fire(arrow); run(32); fire(arrow, 'pointerup');
      }
      expect.fail(`never reached ${part}`);
    },
  };
}

beforeEach(() => {
  const saved = new Map([['gladius.character', JSON.stringify(PLAYER)], ['gladius.language', 'en']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) });
  vi.stubGlobal('document', { createElement: () => {
    let onInput: Handler = () => undefined;
    return { value: '', style: {}, blur: () => undefined,
      addEventListener: (event: string, handler: Handler) => { if (event === 'input') onInput = handler; }, fire: () => onInput() };
  } });
});
afterEach(() => vi.unstubAllGlobals());

describe('TECH-138 data-loss regressions', () => {
  it.each([
    { label: 'blank name', field: 0, value: '   ', repaired: 'Nika' },
    { label: 'oversized name', field: 0, value: 'x'.repeat(21), repaired: 'Nika' },
    { label: 'missing pet name', field: 1, value: '', repaired: 'Cat' },
  ])('rejects $label without replacing the active character or losing club progress', ({ field, value, repaired }) => {
    const game = runningGame({ room: 'club', late: true, kimonoOn: true });
    for (let count = 0; count < 7; count += 1) game.tap(pushUpButtonPlace(SIZE.width, SIZE.height));
    expect(game.words()).toContain('7 / 100');
    const active = game.character();
    const time = game.clock.totalMs();
    game.settings('settings');
    game.field(field, value);
    game.tapText(TEXTS.en.ready);
    game.run(5_000);
    expect(game.current()).toBe('character-setup');
    expect(game.character()).toBe(active);
    expect(game.clock.totalMs()).toBe(time);
    game.field(field, repaired);
    game.tapText(TEXTS.en.ready);
    expect(game.current()).toBe('training');
    expect(game.words()).toContain('7 / 100');
    expect(game.transitions).toEqual(['sleep:training']);
  });

  it('retains cooking time and a half-eaten meal across both settings screens', () => {
    const game = runningGame({ room: 'mcdonalds', from: 'clubStreet', kimonoOn: true });
    game.use('counter');
    const menu = menuLayout(SIZE.width, SIZE.height);
    for (const dish of ['burger', 'cola'] as const) {
      const box = menu.dishes[dish];
      game.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    }
    game.tapText(TEXTS.en.mcdonalds.order);
    game.run(4_000);
    game.settings('gameSettings');
    game.run(15_000);
    game.tapText(TEXTS.en.back);
    game.run(5_999);
    expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(0);
    game.run(1);
    expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(1);
    game.use('table');
    game.run(600);
    game.settings('settings');
    game.field(0, 'New Nika');
    game.run(15_000);
    game.tapText(TEXTS.en.ready);
    game.run(899);
    expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    game.run(1);
    expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(0);
    expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(1);
    expect(game.transitions).toEqual(['sleep:training', 'sleep:training']);
  });

  it('retains the original nap endpoint through a character visit and a game-settings visit', () => {
    const game = runningGame({ room: 'bedroom', kimonoOn: true });
    game.use('bed');
    const start = game.clock.totalMs();
    game.run(250);
    for (const kind of ['settings', 'gameSettings'] as const) {
      const before = game.clock.totalMs();
      game.settings(kind);
      game.clock.run(16);
      expect(game.clock.totalMs(), 'a pending clock tick must not consume paused nap time').toBe(before);
      game.run(9_000);
      expect(game.clock.totalMs()).toBe(before);
      game.tapText(kind === 'settings' ? TEXTS.en.ready : TEXTS.en.back);
    }
    game.run(750);
    expect(game.clock.totalMs()).toBeCloseTo(start + 60_000, 5);
    game.run(3_000);
    expect(game.clock.totalMs()).toBeCloseTo(start + 61_000, 5);
  });
});
});

describe('online players list per window orientation', () => {
  const SIDEWAYS_PHONE = { width: 750, height: 331 } as const;
  const NAMES = ['Nino', 'Luka', 'Mariam', 'Giorgi', 'Ana', 'Saba', 'Elene', 'Dato', 'Tamar', 'Levan'] as const;
  type Shape = {
    kind: 'container' | 'text' | 'rectangle'; text: string; x: number; y: number; width: number; height: number;
    fontSize: number; originX: number; originY: number; scale: number; visible: boolean; parent?: Shape;
  };

  const right = (box: Rect): number => box.x + box.width;
  const bottom = (box: Rect): number => box.y + box.height;
  const overlaps = (a: Rect, b: Rect): boolean =>
    a.x < right(b) - 0.01 && b.x < right(a) - 0.01 && a.y < bottom(b) - 0.01 && b.y < bottom(a) - 0.01;

  function expectInsideWindow(box: Rect, what: string): void {
    const { width, height } = SIDEWAYS_PHONE;
    expect(box.width > 0 && box.height > 0, `${what} has a size`).toBe(true);
    expect(box.x, `${what} left`).toBeGreaterThanOrEqual(-0.01);
    expect(right(box), `${what} right`).toBeLessThanOrEqual(width + 0.01);
    expect(box.y, `${what} below the clock`).toBeGreaterThanOrEqual(clockStripHeight(width, height) - 0.01);
    expect(bottom(box), `${what} bottom`).toBeLessThanOrEqual(height + 0.01);
  }

  function rosterOnScreen() {
    const shapes: Shape[] = [];
    const make = (init: Partial<Shape> & Pick<Shape, 'kind'>): object => {
      const shape: Shape = {
        text: '', x: 0, y: 0, width: 0, height: 0, fontSize: 16, scale: 1, visible: true,
        originX: init.kind === 'text' ? 0 : 0.5, originY: init.kind === 'text' ? 0 : 0.5, ...init,
      };
      shapes.push(shape);
      const own: Record<string, unknown> = {
        get width() { return shape.kind === 'text' ? [...shape.text].length * 0.6 * shape.fontSize : shape.width; },
        add: (children: object | readonly object[]) => {
          for (const child of Array.isArray(children) ? children : [children]) {
            const target = owners.get(child);
            if (target !== undefined) target.parent = shape;
          }
          return handle;
        },
        setPosition: (x: number, y: number) => { Object.assign(shape, { x, y }); return handle; },
        setOrigin: (originX = 0.5, originY = originX) => { Object.assign(shape, { originX, originY }); return handle; },
        setScale: (scale: number) => { shape.scale = scale; return handle; },
        setDisplaySize: (width: number, height: number) => { Object.assign(shape, { width, height }); return handle; },
        setSize: (width: number, height: number) => { Object.assign(shape, { width, height }); return handle; },
        setText: (text: string) => { shape.text = text; return handle; },
        setFontSize: (size: string | number) => { shape.fontSize = Number.parseFloat(String(size)); return handle; },
        setVisible: (visible: boolean) => { shape.visible = visible; return handle; },
        destroy: () => { shape.visible = false; },
      };
      const handle: object = new Proxy(own, { get: (target, key) => (key in target || key === 'then' ? Reflect.get(target, key) : () => handle) });
      owners.set(handle, shape);
      return handle;
    };
    const owners = new Map<object, Shape>();
    const scene = {
      scale: { ...SIDEWAYS_PHONE },
      add: {
        container: (x = 0, y = 0) => make({ kind: 'container', x, y }),
        text: (x: number, y: number, text: string, style?: { fontSize?: string }) =>
          make({ kind: 'text', x, y, text, fontSize: Number.parseFloat(style?.fontSize ?? '16') }),
        rectangle: (x: number, y: number, width: number, height: number) => make({ kind: 'rectangle', x, y, width, height }),
      },
    };
    const session = {
      requestRoster: () => undefined,
      roster: () => ({ players: NAMES.map((name, index) => ({ id: index + 1, name })) }),
      rosterCursor: () => 0,
      session: () => ({}),
    };
    const view = addRoster(scene as unknown as Parameters<typeof addRoster>[0], { session: session as unknown as GameSession, close: () => undefined, texts: TEXTS.en.online });
    const shown = (shape: Shape): boolean => shape.visible && (shape.parent === undefined || shown(shape.parent));
    const place = (shape: Shape): { x: number; y: number; scale: number } => {
      if (shape.parent === undefined) return { x: shape.x, y: shape.y, scale: shape.scale };
      const parent = place(shape.parent);
      return { x: parent.x + parent.scale * shape.x, y: parent.y + parent.scale * shape.y, scale: parent.scale * shape.scale };
    };
    const box = (shape: Shape): Rect => {
      const { x, y, scale } = place(shape);
      const width = scale * (shape.kind === 'text' ? [...shape.text].length * 0.6 * shape.fontSize : shape.width);
      const height = scale * (shape.kind === 'text' ? 1.2 * shape.fontSize : shape.height);
      return { x: x - shape.originX * width, y: y - shape.originY * height, width, height };
    };
    return {
      names: () => shapes.filter((shape) => shape.kind === 'text' && shown(shape) && (NAMES as readonly string[]).includes(shape.text)).map(box),
      buttons: () => shapes.filter((shape) => shape.kind === 'rectangle' && shown(shape)).map(box),
      destroy: view.destroy,
    };
  }

  it('lays out at least three rows and touch-sized buttons that cover no row in a sideways phone window', () => {
    const { width, height } = SIDEWAYS_PHONE;
    const layout = rosterLayout(width, height);
    expect(layout.rowsPerView).toBeGreaterThanOrEqual(3);
    expect(layout.rows).toHaveLength(layout.rowsPerView);
    for (const [index, row] of layout.rows.entries()) {
      expectInsideWindow(row, `row ${index}`);
      for (const other of layout.rows.slice(index + 1)) expect(overlaps(row, other), `row ${index} overlaps another row`).toBe(false);
    }
    for (const [name, button] of Object.entries(layout.buttons)) {
      expectInsideWindow(button, name);
      expect(button.width, `${name} touch width`).toBeGreaterThanOrEqual(44);
      expect(button.height, `${name} touch height`).toBeGreaterThanOrEqual(44);
      for (const [index, row] of layout.rows.entries()) expect(overlaps(button, row), `${name} covers row ${index}`).toBe(false);
    }
  });

  it('shows at least three joined player names per page with no button over a name in a sideways phone window', () => {
    const roster = rosterOnScreen();
    const names = roster.names();
    expect(names.length).toBeGreaterThanOrEqual(3);
    const buttons = roster.buttons();
    expect(buttons).toHaveLength(4);
    for (const [index, name] of names.entries()) {
      expectInsideWindow(name, `name ${index}`);
      for (const [other, button] of buttons.entries()) expect(overlaps(name, button), `button ${other} covers name ${index}`).toBe(false);
    }
    roster.destroy();
  });
});
