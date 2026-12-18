import EventEmitter from 'eventemitter3';
import { assert } from 'vitest';

import { CHARACTER_REGISTRY_KEY, type Character } from '../../character';
import { GAME_CLOCK_KEY, GameClock } from '../../game-clock';
import type { Language } from '../../language';
import { CharacterSetupScene } from '../../scenes/character-setup';
import { ClockScene } from '../../scenes/clock';
import { pushUpButtonPlace } from '../../scenes/club';
import { GameSettingsScene } from '../../scenes/game-settings';
import { CHARACTER_SETUP_SCENE_KEY, CLOCK_SCENE_KEY, GAME_SETTINGS_SCENE_KEY, SCHOOL_GOAL_SCENE_KEY, TRAINING_SCENE_KEY } from '../../scenes/scene-keys';
import { SchoolGoalScene } from '../../scenes/school-goal';
import { buttonLayout, handPlace, TrainingScene } from '../../scenes/training';

type Data = NonNullable<Parameters<TrainingScene['create']>[0]> & {
  readonly resumeTraining?: boolean;
  readonly language?: Language;
  readonly isOrdinary?: () => boolean;
};
type Scene = TrainingScene | CharacterSetupScene | GameSettingsScene | ClockScene | SchoolGoalScene;
type Field = { value: string; style: object; blur: () => void; addEventListener: (event: string, callback: () => void) => void; fire: () => void };
export type Node = {
  kind: string; key: string; text: string; x: number; y: number;
  displayWidth: number; displayHeight: number; originX: number; originY: number;
  depth: number; visible: boolean; interactive: boolean; angle: number; fontSize: number;
  handlers: EventEmitter;
};
type State = { nodes: Node[]; fields: Field[]; active: boolean; visible: boolean; events: EventEmitter };
const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, floor: 3, belt: 'white', kimono: 'blue', pet: 'none' };
const FINGER = { id: 1, pointerId: 11, isDown: true };

function fluent<T extends object>(target: T): T {
  const self: T = new Proxy(target, { get: (own, key) => key in own || key === 'then' ? Reflect.get(own, key) : () => self });
  return self;
}

export function openCombinedGame(data: Data) {
  const storage = new Map<string, string>([['gladius.character', JSON.stringify(PLAYER)], ['gladius.language', 'en']]);
  let refused = false;
  let refusedWrites = 0;
  const page = new EventTarget();
  const device = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (refused) { refusedWrites += 1; throw new Error('quota exceeded'); }
        storage.set(key, value);
      },
    },
    document: { createElement: (): Field => {
      let input: () => void = () => undefined;
      return { value: '', style: {}, blur: () => undefined,
        addEventListener: (event, callback) => { if (event === 'input') input = callback; }, fire: () => input() };
    } },
    addEventListener: page.addEventListener.bind(page),
    removeEventListener: page.removeEventListener.bind(page),
  };
  const states = new Map<string, State>();
  const scenes = new Map<string, Scene>([
    [TRAINING_SCENE_KEY, new TrainingScene()], [CHARACTER_SETUP_SCENE_KEY, new CharacterSetupScene()],
    [GAME_SETTINGS_SCENE_KEY, new GameSettingsScene()], [CLOCK_SCENE_KEY, new ClockScene()],
  ]);
  const registry = new Map<string, unknown>([[CHARACTER_REGISTRY_KEY, PLAYER]]);
  const registryApi = { get: (key: string) => registry.get(key), set: (key: string, value: unknown) => registry.set(key, value), has: (key: string) => registry.has(key) };
  const scale = Object.assign(new EventEmitter(), { width: 1180, height: 820 });
  const keyboard = new EventEmitter();
  const gameEvents = new EventEmitter();
  const textures = new Map<string, { width: number; height: number }>();
  const transitions: { key: string; data?: Data }[] = [];
  const lifecycle: string[] = [];
  const controlsUsed: string[] = [];
  let current = TRAINING_SCENE_KEY;
  let room = data.room ?? 'bedroom';
  let playerBody: Node | undefined;
  let now = 0;
  let queued: (() => void)[] = [];
  let timers: { at: number; call: () => void; owner: string }[] = [];
  const state = (key: string): State => { const value = states.get(key); assert(value !== undefined, `scene ${key} exists`); return value; };
  const shown = (key = current): Node[] => state(key).nodes.filter((node) => node.visible).sort((a, b) => a.depth - b.depth);
  const stop = (key: string): void => {
    if (!states.has(key)) return;
    state(key).events.emit('shutdown'); states.delete(key);
    timers = timers.filter((timer) => timer.owner !== key);
    if (key === TRAINING_SCENE_KEY) keyboard.removeAllListeners();
  };
  const objects = (key: string) => {
    const draw = (kind: string, x: number, y: number, width: number, height: number, content = ''): object => {
      const node: Node = { kind, key: kind === 'image' ? content : '', text: kind === 'text' ? content : '', x, y,
        displayWidth: width, displayHeight: height, originX: 0.5, originY: 0.5, depth: 0,
        visible: true, interactive: false, angle: 0, fontSize: 16, handlers: new EventEmitter() };
      state(key).nodes.push(node);
      Object.defineProperties(node, { width: { get: () => node.displayWidth }, height: { get: () => node.displayHeight } });
      const set = (changes: Partial<Node>): object => Object.assign(node, changes) && handle;
      const handle: object = fluent(Object.assign(node, {
        setPosition: (x: number, y: number) => set({ x, y }), setX: (x: number) => set({ x }), setY: (y: number) => set({ y }),
        setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
        setSize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
        setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
        setScale: (sx: number, sy = sx) => { const own = textures.get(node.key) ?? { width, height }; return set({ displayWidth: own.width * sx, displayHeight: own.height * sy }); },
        setTexture: (next: string) => {
          const before = textures.get(node.key) ?? { width: 1, height: 1 };
          const after = textures.get(next) ?? { width: 1, height: 1 };
          return set({ key: next, displayWidth: node.displayWidth * after.width / before.width, displayHeight: node.displayHeight * after.height / before.height });
        },
        setText: (text: string | number) => set({ text: String(text), displayWidth: String(text).length * node.fontSize * 0.6 }),
        setFontSize: (size: number | string) => { const fontSize = Number.parseFloat(String(size)); return set({ fontSize, displayWidth: node.text.length * fontSize * 0.6, displayHeight: fontSize * 1.2 }); },
        setAngle: (angle: number) => set({ angle }), setDepth: (depth: number) => set({ depth }),
        setVisible: (visible: boolean) => set({ visible }), setInteractive: () => set({ interactive: true }),
        disableInteractive: () => set({ interactive: false }), destroy: () => set({ visible: false, interactive: false }),
        on: (event: string, callback: (...args: unknown[]) => void, context?: unknown) => { node.handlers.on(event, callback, context); return handle; },
      }));
      return handle;
    };
    return {
      image: (x: number, y: number, key: string) => { const own = textures.get(key) ?? { width: 1, height: 1 }; return draw('image', x, y, own.width, own.height, key); },
      text: (x: number, y: number, text: string) => draw('text', x, y, text.length * 9.6, 19.2, text),
      circle: (x = 0, y = 0, r = 1) => draw('circle', x, y, r * 2, r * 2),
      rectangle: (x = 0, y = 0, width = 1, height = 1) => draw('rectangle', x, y, width, height),
      triangle: () => draw('triangle', 0, 0, 1, 1), graphics: () => draw('graphics', 0, 0, 1, 1),
      container: () => fluent({}),
      dom: (_x: number, _y: number, field: Field) => { state(key).fields.push(field); return fluent({}); },
    };
  };
  const open = (key: string, nextData?: Data, overlay = false): void => {
    if (states.has(key)) stop(key);
    const scene = scenes.get(key); assert(scene !== undefined);
    states.set(key, { nodes: [], fields: [], active: true, visible: true, events: new EventEmitter() });
    if (!overlay) current = key;
    const sceneState = state(key);
    Object.assign(scene, {
      registry: registryApi, scale, add: objects(key), events: sceneState.events,
      game: { events: gameEvents }, input: Object.assign(new EventEmitter(), { keyboard }),
      textures: { exists: (key: string) => textures.has(key) },
      load: fluent({ svg: (key: string, _url: string, raster?: { width?: number; height?: number }) => textures.set(key, { width: raster?.width ?? 1, height: raster?.height ?? 1 }) }),
      cache: { audio: { exists: () => false } }, sound: fluent({}), tweens: fluent({}),
      cameras: { main: fluent({}) },
      time: { delayedCall: (delay: number, call: () => void) => { const timer = { at: now + delay, call, owner: key }; timers.push(timer); return { remove: () => { timers = timers.filter((other) => other !== timer); } }; } },
      scene: {
        get: (other: string) => scenes.get(other),
        add: (other: string, Constructor: new () => Scene) => { const child = new Constructor(); scenes.set(other, child); return child; },
        isActive: (other: string) => states.get(other)?.active === true,
        isVisible: (other: string) => states.get(other)?.visible === true,
        bringToTop: () => undefined,
        launch: (other: string, launchData?: Data) => {
          if (other === SCHOOL_GOAL_SCENE_KEY) open(other, launchData, true);
          else queued.push(() => open(other, launchData));
        },
        sleep: () => { sceneState.active = false; sceneState.visible = false; sceneState.events.emit('sleep'); lifecycle.push('sleep:' + key); },
        wake: (other: string) => queued.push(() => { current = other; state(other).active = true; state(other).visible = true; state(other).events.emit('wake'); lifecycle.push('wake:' + other); }),
        stop: (other = key) => stop(other),
        restart: (restartData?: Data) => { transitions.push({ key, data: restartData }); queued.push(() => open(key, restartData)); },
        start: (other: string, startData?: Data) => { transitions.push({ key: other, data: startData }); queued.push(() => { stop(key); open(other, startData); }); },
        setVisible: (visible: boolean) => { sceneState.visible = visible; },
      },
    });
    if (scene instanceof TrainingScene) { room = nextData?.room ?? 'bedroom'; scene.init(nextData); scene.preload(); scene.create(nextData); playerBody = sceneState.nodes.find((node) => /^room-(girl|boy)(-moving-(front|side))?$/.test(node.key)); }
    else if (scene instanceof CharacterSetupScene) scene.create(nextData);
    else if (scene instanceof SchoolGoalScene) { assert(nextData?.language !== undefined && nextData.isOrdinary !== undefined); scene.create({ language: nextData.language, isOrdinary: nextData.isOrdinary }); }
    else scene.create();
  };
  const flush = (): void => { const actions = queued; queued = []; for (const action of actions) action(); };
  const body = (): Node => {
    if (playerBody?.visible !== true) playerBody = [...state(TRAINING_SCENE_KEY).nodes].reverse().find((node) => node.visible && /^room-(girl|boy)(-moving-(front|side))?$/.test(node.key));
    assert(playerBody !== undefined, 'the actual player body exists'); return playerBody;
  };
  const tap = ({ x, y }: { x: number; y: number }, event = 'pointerdown', wasTouch = false): void => {
    const node = shown().filter((node) => node.interactive && (node.kind === 'circle'
      ? Math.hypot(x - node.x, y - node.y) <= node.displayWidth / 2
      : x >= node.x - node.originX * node.displayWidth && x <= node.x + (1 - node.originX) * node.displayWidth
        && y >= node.y - node.originY * node.displayHeight && y <= node.y + (1 - node.originY) * node.displayHeight)).at(-1);
    if (node !== undefined) controlsUsed.push(shown().find((label) => label.kind === 'text' && label.x === node.x && label.y === node.y)?.text ?? (node.key || node.kind));
    node?.handlers.emit(event, wasTouch ? { ...FINGER, wasTouch: true } : FINGER, 0, 0, { stopPropagation: () => undefined }); flush();
  };
  const run = (ms: number): void => {
    for (let elapsed = 0; elapsed < ms;) {
      const delta = Math.min(20, ms - elapsed); elapsed += delta; now += delta;
      const due = timers.filter((timer) => timer.at <= now && states.get(timer.owner)?.active);
      timers = timers.filter((timer) => !due.includes(timer)); for (const timer of due) timer.call();
      const clockScene = scenes.get(CLOCK_SCENE_KEY); assert(clockScene instanceof ClockScene); clockScene.update(now, delta);
      if (states.get(TRAINING_SCENE_KEY)?.active) { const training = scenes.get(TRAINING_SCENE_KEY); assert(training instanceof TrainingScene); training.update(now, delta); }
      const hud = scenes.get(SCHOOL_GOAL_SCENE_KEY); if (hud instanceof SchoolGoalScene && states.get(SCHOOL_GOAL_SCENE_KEY)?.active) hud.update();
      flush();
    }
  };
  const button = (name: keyof ReturnType<typeof buttonLayout>, event = 'pointerdown', wasTouch = false): void => tap(buttonLayout(scale.width, scale.height)[name], event, wasTouch);
  const key = (code: string, type: 'keydown' | 'keyup' = 'keydown'): void => {
    if (!states.get(TRAINING_SCENE_KEY)?.active) return;
    keyboard.emit(type, { code, key: code === 'Space' ? ' ' : code, type, repeat: false,
      altKey: false, ctrlKey: false, metaKey: false, target: { tagName: 'BODY' }, preventDefault: () => undefined });
  };
  return {
    device,
    start: () => {
      open(CLOCK_SCENE_KEY, undefined, true);
      const value = registry.get(GAME_CLOCK_KEY); assert(value instanceof GameClock);
      if (data.room === 'club') value.run(25 * 60 * 3_000);
      open(TRAINING_SCENE_KEY, data);
    },
    run, tap, key, body, button, transitions, lifecycle, controlsUsed,
    clock: (): GameClock => { const clock = registry.get(GAME_CLOCK_KEY); assert(clock instanceof GameClock); return clock; },
    room: () => room, current: () => current, shown, window: scale,
    character: () => registry.get(CHARACTER_REGISTRY_KEY),
    words: () => shown().filter((node) => node.kind === 'text').map((node) => node.text.replace(/\s+/g, ' ').trim()),
    pictures: (key: string) => shown(TRAINING_SCENE_KEY).filter((node) => node.kind === 'image' && node.key === key),
    checkpoint: (): unknown => { page.dispatchEvent(new Event('pagehide')); const raw = storage.get('gladius.inventory'); return raw === undefined ? undefined : JSON.parse(raw); },
    refuseSaves: () => { refused = true; }, refusedWrites: () => refusedWrites,
    resize: (size: { width: number; height: number }) => { Object.assign(scale, size); scale.emit('resize', size); },
    holdKey: (code: string, ms: number) => { key(code); run(ms); key(code, 'keyup'); run(20); },
    eat: () => tap(pushUpButtonPlace(scale.width, scale.height)),
    text: (words: string) => { const label = shown().find((node) => node.kind === 'text' && node.text === words); assert(label !== undefined, `actual ${words} label exists`); tap({ x: label.x, y: label.y }); },
    field: (index: number, value: string) => { const field = state(current).fields[index]; assert(field !== undefined); field.value = value; field.fire(); },
    until: (ready: () => boolean) => { for (let elapsed = 0; elapsed < 120_000 && !ready(); elapsed += 100) run(100); assert(ready(), 'the requested complete state is reached'); },
    use: (part: Parameters<typeof handPlace>[0]) => {
      const point = handPlace(part, scale.width, scale.height);
      for (let step = 0; step < 400; step += 1) {
        if (shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - point.x, node.y - point.y) < 0.5)) { tap(point); return; }
        const actor = body(); const name = actor.x + (0.5 - actor.originX) * actor.displayWidth < point.x ? 'right' : 'left';
        button(name); run(40); button(name, 'pointerup');
      }
      assert(false, `the real ${part} hand is reachable`);
    },
  };
}
