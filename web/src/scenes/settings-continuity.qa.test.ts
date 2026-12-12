import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CHARACTER_REGISTRY_KEY, type Character } from '../character';
import { GAME_CLOCK_KEY, type GameClock } from '../game-clock';
import { nativeHud } from '../qa/school98/native-hud';
import { TEXTS } from '../texts';
import { CharacterSetupScene } from './character-setup';
import { ClockScene } from './clock';
import { pushUpButtonPlace } from './club';
import { GameSettingsScene } from './game-settings';
import { DISH_PICTURES } from './mcdonalds-dishes';
import { menuLayout } from './mcdonalds-menu';
import { buttonLayout, handPlace, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scene: class {},
  Scale: { Events: { RESIZE: 'resize' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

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
