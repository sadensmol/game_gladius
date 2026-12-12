import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TRAINER_HELLO, TRAINER_START } from '../assets';
import { CHARACTER_REGISTRY_KEY, type Character } from '../character';
import { GAME_AUDIO_KEY } from '../game-audio';
import { GAME_CLOCK_KEY, type GameClock } from '../game-clock';
import { type Notice, onNotice } from '../notices';
import { nativeHud } from '../qa/school98/native-hud';
import { CharacterSetupScene } from './character-setup';
import { ClockScene } from './clock';
import { GameSettingsScene } from './game-settings';
import { buttonLayout, TrainingScene } from './training';

vi.mock('phaser', () => ({ Scene: class {}, Math: { Clamp: (v: number, min: number, max: number) => Math.max(min, Math.min(max, v)) } }));

const SIZE = { width: 1180, height: 820 };
const PLAYER: Character = { gender: 'boy', age: 10, name: 'Nika', pet: 'none', belt: 'white', kimono: 'blue', floor: 3 };
const FINGER = { id: 1, isDown: true };
type Handler = (...args: unknown[]) => void;
type Field = { value: string; fire: () => void };
type Drawn = {
  kind: string; key: string; text: string; x: number; y: number; width: number; height: number;
  angle: number; visible: boolean; interactive: boolean; handlers: Map<string, Handler[]>;
};
type SceneData = { readonly resumeTraining?: boolean };
type State = { nodes: Drawn[]; fields: Field[]; events: Map<string, Handler[]>; active: boolean };

function fluent<T extends object>(own: T): T {
  const proxy: T = new Proxy(own, { get: (target, key) => key in target || key === 'then' ? Reflect.get(target, key) : () => proxy });
  return proxy;
}

function runningClub() {
  const training = new TrainingScene();
  const scenes = new Map<string, TrainingScene | CharacterSetupScene | GameSettingsScene>([
    ['training', training], ['character-setup', new CharacterSetupScene()], ['game-settings', new GameSettingsScene()],
  ]);
  const effects: string[] = [];
  const loadedAudio = new Set<string>();
  const registry = new Map<string, unknown>([
    [CHARACTER_REGISTRY_KEY, PLAYER],
    [GAME_AUDIO_KEY, { enterRoom: () => undefined, leaveRoom: () => undefined, pauseRoom: () => undefined, resumeRoom: () => undefined, applySettings: () => undefined,
      playSpeech: ({ key }: { key: string }) => { effects.push(key); return undefined; },
      playEffect: ({ key }: { key: string }) => effects.push(key) }],
  ]);
  const states = new Map<string, State>();
  const transitions: string[] = [];
  let current = 'training';
  let next: (() => void) | undefined;
  let updateHud = (): void => undefined;
  let time = 0;
  let notice: Notice | undefined;
  onNotice((value) => { notice = value; });
  const state = (key: string): State => states.get(key) ?? expect.fail(`missing scene ${key}`);
  const shown = (key = current): Drawn[] => state(key).nodes.filter((node) => node.visible);
  const objects = (key: string) => {
    const draw = (kind: string, x = 0, y = 0, width = 1, height = 1, content = '') => {
      const node: Drawn = { kind, key: kind === 'image' ? content : '', text: kind === 'text' ? content : '', x, y, width, height,
        angle: 0, visible: true, interactive: false, handlers: new Map() };
      state(key).nodes.push(node);
      const set = (change: Partial<Drawn>): object => Object.assign(node, change) && object;
      const object: object = fluent(Object.assign(node, {
        setPosition: (x: number, y: number) => set({ x, y }), setX: (x: number) => set({ x }), setY: (y: number) => set({ y }),
        setDisplaySize: (width: number, height: number) => set({ width, height }), setAngle: (angle: number) => set({ angle }),
        setTexture: (key: string) => set({ key }), setText: (text: string) => set({ text }), setVisible: (visible: boolean) => set({ visible }),
        setInteractive: () => set({ interactive: true }), destroy: () => set({ visible: false, interactive: false }),
        on: (event: string, callback: Handler) => { node.handlers.set(event, [...(node.handlers.get(event) ?? []), callback]); return object; },
      }));
      return object;
    };
    return {
      image: (x: number, y: number, key: string) => draw('image', x, y, 1, 1, key),
      text: (x: number, y: number, text: string) => draw('text', x, y, 100, 20, text),
      circle: (x: number, y: number, radius: number) => draw('circle', x, y, radius * 2, radius * 2),
      rectangle: (x: number, y: number, width: number, height: number) => draw('rectangle', x, y, width, height),
      triangle: () => draw('triangle'), graphics: () => draw('graphics'), container: () => fluent({}),
      dom: (_x: number, _y: number, field: Field) => { state(key).fields.push(field); return fluent({}); },
    };
  };
  const registryApi = { get: (key: string) => registry.get(key), set: (key: string, value: unknown) => registry.set(key, value) };
  const emit = (key: string, event: string): void => { for (const callback of [...(state(key).events.get(event) ?? [])]) callback(); };
  const open = (key: string, data?: SceneData): void => {
    const scene = scenes.get(key) ?? expect.fail(`unknown scene ${key}`);
    states.set(key, { nodes: [], fields: [], events: new Map(), active: true });
    current = key;
    const events = state(key).events;
    Object.assign(scene, {
      add: objects(key), registry: registryApi, input: fluent({}), tweens: fluent({}), scale: fluent({ ...SIZE }), cameras: { main: fluent({}) },
      cache: { audio: { exists: () => true } }, sound: fluent({}),
      load: fluent({ audio: (sound: string) => loadedAudio.add(sound) }),
      events: {
        on: (event: string, callback: Handler) => events.set(event, [...(events.get(event) ?? []), callback]),
        off: (event: string, callback: Handler) => events.set(event, (events.get(event) ?? []).filter((each) => each !== callback)),
        once: (event: string, callback: Handler) => {
          const once = () => { events.set(event, (events.get(event) ?? []).filter((each) => each !== once)); callback(); };
          events.set(event, [...(events.get(event) ?? []), once]);
        },
      },
      scene: {
        sleep: () => { state(key).active = false; transitions.push(`sleep:${key}`); },
        launch: (other: string, data?: SceneData) => { next = () => open(other, data); },
        wake: (other: string) => { next = () => { current = other; state(other).active = true; emit(other, 'wake'); }; },
        stop: () => { emit(key, 'shutdown'); states.delete(key); },
        start: () => expect.fail('settings must not replace the running club'),
        restart: () => expect.fail('settings must not restart the running club'),
      },
    });
    if (scene === training) {
      const hud = nativeHud(training);
      Object.assign(training, { scene: hud.plugin });
      updateHud = hud.update;
    }
    if ('preload' in scene) scene.preload();
    if (scene instanceof TrainingScene) scene.create({ room: 'club', kimonoOn: true });
    else if (scene instanceof CharacterSetupScene) scene.create(data);
    else scene.create();
  };
  states.set('clock', { nodes: [], fields: [], events: new Map(), active: true });
  const clock = new ClockScene();
  Object.assign(clock, { add: objects('clock'), registry: registryApi, scale: fluent({ ...SIZE }),
    scene: { isActive: (key: string) => states.get(key)?.active === true } });
  clock.create();
  open('training');
  const tap = (node: Drawn): void => {
    for (const callback of node.handlers.get('pointerdown') ?? []) callback(FINGER, 0, 0);
    const action = next; next = undefined; action?.();
  };
  const run = (ms: number): void => {
    for (let elapsed = 0; elapsed < ms;) {
      const delta = Math.min(16, ms - elapsed); elapsed += delta; time += delta;
      clock.update(time, delta);
      if (state('training').active) training.update(time, delta);
      updateHud();
    }
  };
  return {
    run, effects, loadedAudio, transitions,
    clock: registry.get(GAME_CLOCK_KEY) as GameClock,
    character: () => registry.get(CHARACTER_REGISTRY_KEY),
    current: () => current, notice: () => notice,
    bodies: () => shown('training').filter(({ kind, key }) => kind === 'image' && /^room-(boy|girl)(-moving-(front|side))?$/.test(key)),
    button: (name: keyof ReturnType<typeof buttonLayout>) => {
      const { x, y } = buttonLayout(SIZE.width, SIZE.height)[name];
      tap(shown().find((node) => node.interactive && node.kind === 'circle' && node.x === x && node.y === y) ?? expect.fail(`no ${name}`));
    },
    words: (text: string) => {
      const label = shown().find((node) => node.text === text) ?? expect.fail(`no ${text}`);
      tap(shown().filter((node) => node.interactive && Math.abs(node.x - label.x) <= node.width / 2 && Math.abs(node.y - label.y) <= node.height / 2).at(-1) ?? expect.fail(`no control for ${text}`));
    },
    captions: () => shown().filter((node) => node.kind === 'text').map((node) => node.text),
    field: (value: string) => { const field = state(current).fields[0] ?? expect.fail('no name field'); field.value = value; field.fire(); },
  };
}

function snapshot(nodes: Drawn[]) {
  return nodes.map(({ key, x, y, width, height, angle }) => ({ key, x, y, width, height, angle }));
}

beforeEach(() => {
  const stored = new Map([['gladius.character', JSON.stringify(PLAYER)], ['gladius.language', 'en']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) });
  vi.stubGlobal('document', { createElement: () => {
    let input: Handler = () => undefined;
    return { value: '', style: {}, blur: () => undefined,
      addEventListener: (event: string, handler: Handler) => { if (event === 'input') input = handler; }, fire: () => input() };
  } });
});
afterEach(() => vi.unstubAllGlobals());

describe('integrated warm-up and settings', () => {
  it('pauses and resumes the same course and classmates across both real settings screens', () => {
    const game = runningClub();
    game.run(4_000);
    for (const kind of ['gameSettings', 'settings'] as const) {
      const people = game.bodies();
      const before = snapshot(people);
      const time = game.clock.totalMs();
      game.button('left');
      expect(game.notice()).toBe('finishWarmUp');
      game.button(kind);
      expect(game.notice()).toBeUndefined();
      game.run(12_000);
      expect(game.clock.totalMs()).toBe(time);
      expect(snapshot(game.bodies())).toEqual(before);
      game.words(kind === 'gameSettings' ? 'Back' : 'Done');
      expect(game.bodies()).toEqual(people);
      expect(snapshot(game.bodies())).toEqual(before);
      game.run(400);
      expect(snapshot(game.bodies())).not.toEqual(before);
    }
    game.run(90_000);
    expect(game.bodies()).toHaveLength(5);
    expect(game.effects.filter((key) => key === TRAINER_HELLO.en.key)).toHaveLength(1);
    expect(game.effects.filter((key) => key === TRAINER_START.en.key)).toHaveLength(1);
    expect(game.loadedAudio.has(TRAINER_START.en.key)).toBe(true);
    expect(game.transitions).toEqual(['sleep:training', 'sleep:training']);
  });

  it('keeps warm-up progress while missing-answer notices reject an invalid character edit', () => {
    const game = runningClub();
    game.run(4_000);
    const people = game.bodies();
    const before = snapshot(people);
    const character = game.character();
    const time = game.clock.totalMs();
    game.button('settings');
    game.field('   ');
    game.words('Done');
    expect(game.current()).toBe('character-setup');
    expect(game.notice()).toBe('missingName');
    game.run(12_000);
    expect(game.clock.totalMs()).toBe(time);
    expect(game.character()).toBe(character);
    expect(snapshot(game.bodies())).toEqual(before);
    game.field('New Nika');
    expect(game.notice()).toBeUndefined();
    game.words('Done');
    expect(game.current()).toBe('training');
    expect(game.bodies()).toEqual(people);
    expect(snapshot(game.bodies())).toEqual(before);
    expect(game.character()).toMatchObject({ name: 'New Nika' });
    game.run(400);
    expect(snapshot(game.bodies())).not.toEqual(before);
    expect(game.effects.filter((key) => key === TRAINER_HELLO.en.key)).toHaveLength(1);
  });

  it('retains the actual BJJ demonstration and unfinished answer across both settings screens', () => {
    const control = runningClub();
    const game = runningClub();
    for (const club of [control, game]) {
      club.run(90_000);
      club.words('Practice');
      club.run(1_800);
    }
    game.button('settings');
    game.run(12_000);
    game.words('Done');
    expect(game.captions()).toEqual(control.captions());
    for (const club of [control, game]) {
      club.run(3_600);
      club.words('Frame');
      club.run(500);
    }
    const before = snapshot(game.bodies());
    game.button('gameSettings');
    game.run(12_000);
    game.words('Back');
    expect(snapshot(game.bodies())).toEqual(before);
    expect(game.captions()).toEqual(control.captions());
    for (const club of [control, game]) {
      club.run(1_544);
    }
    expect(game.captions()).toEqual(control.captions());
    for (const club of [control, game]) {
      club.run(2);
      club.words('Hip escape');
      club.run(2_100);
      club.words('Technical stand-up');
      club.run(2_100);
    }
    expect(game.captions()).toEqual(control.captions());
    expect(game.captions().some((text) => text.includes('3 / 3'))).toBe(true);
    expect(game.transitions).toEqual(['sleep:training', 'sleep:training']);
  });
});
