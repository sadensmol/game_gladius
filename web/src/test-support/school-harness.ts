import type * as Phaser from 'phaser';
import { assert, expect, vi } from 'vitest';

import { GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE } from '../assets';
import { type Character, CHARACTER_REGISTRY_KEY } from '../character';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { emptyInventory, type Inventory, type InventoryEntry, takeItem } from '../inventory';
import { type Meeting, MEETING_KEY } from '../meet/meeting';
import { showNotice } from '../notices';
import type { SchoolTime } from '../school-day';
import { TRAINING_SCENE_KEY } from '../scenes/scene-keys';
import { type SchoolVisitParams, startSchoolVisit } from '../scenes/school';
import { type SchoolObject, schoolRoomBoxes } from '../scenes/school-environment';
import { buttonLayout, handButtonName, handPlace, TrainingScene } from '../scenes/training';
import { TEXTS } from '../texts';
import { openCombinedGame } from './combined-game';
import { boxOf, portalBox, portalCenter, portalHand, type Shown } from './fake-game';
import type { comeInWithSettings } from './scene-helpers';

type Handler = (...args: unknown[]) => void;
type Data = NonNullable<Parameters<TrainingScene['create']>[0]>;
type Texture = { readonly url: string; readonly width: number; readonly height: number };
type RuntimeScene = {
  init?(data: unknown): void;
  preload?(): void;
  create?(data: unknown): void;
  update?(time: number, delta: number): void;
};
type SceneState = {
  readonly key: string;
  readonly instance: RuntimeScene;
  objects: Shown[];
  readonly listeners: Map<string, { readonly handler: Handler; readonly context: unknown; readonly once: boolean }[]>;
  resizing: { readonly handler: Handler; readonly context: unknown }[];
  timers: { readonly at: number; readonly call: () => void }[];
  elapsed: number;
  started: boolean;
  active: boolean;
  visible: boolean;
};
const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none', homeStop: 'varketili' };
const FINGER = { id: 1, pointerId: 11 };

function chain<T extends object>(target: T): T {
  const self: T = new Proxy(target, { get: (object, key) => key in object || key === 'then' ? Reflect.get(object, key) : () => self });
  return self;
}

export class ControlledClock extends GameClock {
  snapshot: SchoolTime = { totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' };
  legacy = 860_000;
  readonly writes: string[] = [];
  override totalMs(): number { return this.legacy; }
  override dayMs(): number { return this.snapshot.totalMs % 1_440_000; }
  worldTime(): SchoolTime { return { ...this.snapshot }; }
  override run(): void { this.writes.push('run'); }
  override setPace(): void { this.writes.push('setPace'); }
  override fallAsleep(): void { this.writes.push('fallAsleep'); }
  override nap(): void { this.writes.push('nap'); }
  override wakeUp(): void { this.writes.push('wakeUp'); }
  applySession(): void { this.writes.push('applySession'); }
}

export class SchoolGame {
  readonly scene = new TrainingScene();
  readonly registry = new Map<string, unknown>();
  readonly opened: (Data['room'])[] = [];
  readonly launched: string[] = [];
  readonly scale = { width: 1180, height: 820 };
  private readonly room: SceneState = {
    key: TRAINING_SCENE_KEY, instance: this.scene, objects: [], listeners: new Map(), resizing: [], timers: [],
    elapsed: 0, started: false, active: false, visible: false,
  };
  private readonly scenes = new Map<string, SceneState>([[TRAINING_SCENE_KEY, this.room]]);
  private readonly sceneOrder = [TRAINING_SCENE_KEY];
  private readonly operations: (() => void)[] = [];
  private processing = false;
  private readonly textures = new Map<string, Texture>();
  private next: Data | undefined;
  private elapsed = 0;

  constructor(public data: Data, readonly clock = new ControlledClock(), player: Partial<Character> = {}, meeting?: Meeting) {
    this.registry.set(CHARACTER_REGISTRY_KEY, { ...PLAYER, ...player });
    this.registry.set(GAME_CLOCK_KEY, clock);
    if (meeting) this.registry.set(MEETING_KEY, meeting);
    this.open();
  }

  private draw(kind: Shown['kind'], own: Partial<Shown>, state: SceneState): object {
    const shown: Shown = { kind, key: '', text: '', fontSize: 16, x: 0, y: 0, originX: 0.5, originY: 0.5, displayWidth: 1, displayHeight: 1,
      angle: 0, alpha: 1, depth: 0, visible: true, interactive: false, colors: [], listeners: [], ...own };
    const width = shown.displayWidth;
    const height = shown.displayHeight;
    const set = (changes: Partial<Shown>): object => { Object.assign(shown, changes); return self; };
    const words = (text: string): object => set({ text, displayWidth: text.length * shown.fontSize * 0.6, displayHeight: shown.fontSize * 1.2 });
    const self = chain(Object.assign(shown, {
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setPosition: (x: number, y: number) => set({ x, y }),
      setX: (x: number) => set({ x }), setY: (y: number) => set({ y }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setScale: (x: number, y = x) => set({ displayWidth: width * x, displayHeight: height * y }),
      setAngle: (angle: number) => set({ angle }), setRotation: (radians: number) => set({ angle: radians * 180 / Math.PI }),
      setVisible: (visible: boolean) => set({ visible }), setAlpha: (alpha: number) => set({ alpha }),
      setDepth: (depth: number) => set({ depth }), setName: (name: string) => set({ name }),
      setInteractive: (area?: object, hit?: (area: object, x: number, y: number) => boolean) => set({ interactive: true,
        ...(area !== undefined && hit !== undefined ? { hitTest: (point: { x: number; y: number }) => {
          const box = boxOf(shown);
          return hit(area, (point.x - box.left) * width / box.width, (point.y - box.top) * height / box.height);
        } } : {}) }),
      disableInteractive: () => set({ interactive: false }), destroy: () => set({ visible: false, interactive: false }),
      setText: (text: string | number) => words(String(text)),
      setFontSize: (size: string | number) => { shown.fontSize = Number.parseFloat(String(size)); return words(shown.text); },
      setTexture: (key: string) => {
        const old = this.textures.get(shown.key) ?? { width: 1, height: 1 };
        const next = this.textures.get(key) ?? { width: 1, height: 1 };
        return set({ key, displayWidth: shown.displayWidth * next.width / old.width, displayHeight: shown.displayHeight * next.height / old.height });
      },
      on: (event: string, handler: Handler, context?: unknown) => { shown.listeners.push({ event, handler, context }); return self; },
    }));
    Object.defineProperty(self, 'width', { get: () => shown.displayWidth });
    Object.defineProperty(self, 'height', { get: () => shown.displayHeight });
    state.objects.push(shown);
    return self;
  }

  private open(): void {
    this.attach(this.room);
    this.scene.preload();
    this.scene.create(this.data);
    this.flush();
  }

  private emit(state: SceneState, event: string, ...args: unknown[]): void {
    const listeners = state.listeners.get(event) ?? [];
    state.listeners.set(event, listeners.filter((listener) => !listener.once));
    for (const { handler, context } of listeners) handler.apply(context, args);
  }

  private flush(): void {
    if (this.processing) return;
    this.processing = true;
    try {
      let count = 0;
      while (this.operations.length > 0) {
        assert(count++ < 1_000, 'scene lifecycle operations must settle');
        this.operations.shift()?.();
      }
    } finally {
      this.processing = false;
    }
  }

  private stop(state: SceneState): void {
    if (!state.started) return;
    this.emit(state, 'shutdown');
    state.objects = [];
    state.timers = [];
    state.listeners.clear();
    state.resizing = [];
    state.started = false;
    state.active = false;
    state.visible = false;
  }

  private start(state: SceneState, data: unknown = {}): void {
    this.stop(state);
    this.attach(state);
    state.instance.init?.(data);
    state.instance.preload?.();
    state.instance.create?.(data);
  }

  private plugin(owner: SceneState): object {
    const find = (key = owner.key): SceneState | undefined => this.scenes.get(key);
    const plugin: object = {
      add: (key: string, config: RuntimeScene | (new () => RuntimeScene), autoStart = false, data: unknown = {}) => {
        assert(!this.scenes.has(key), `scene ${key} must have a unique key`);
        const state: SceneState = {
          key, instance: typeof config === 'function' ? new config() : config,
          objects: [], listeners: new Map(), resizing: [], timers: [], elapsed: 0, started: false, active: false, visible: false,
        };
        this.scenes.set(key, state);
        this.sceneOrder.push(key);
        if (autoStart) this.operations.push(() => this.start(state, data));
        return state.instance;
      },
      get: (key: string) => find(key)?.instance ?? null,
      isActive: (key = owner.key) => { const state = find(key); return state === undefined ? null : state.started && state.active; },
      isVisible: (key = owner.key) => { const state = find(key); return state === undefined ? null : state.started && state.visible; },
      launch: (key: string, data: unknown = {}) => {
        this.launched.push(key);
        if (key !== owner.key) this.operations.push(() => { const state = find(key); if (state) this.start(state, data); });
        return plugin;
      },
      pause: (key = owner.key) => {
        const state = find(key);
        if (state?.started && state.active) { state.active = false; this.emit(state, 'pause'); }
        return plugin;
      },
      sleep: (key = owner.key) => {
        const state = find(key);
        if (state?.started) { state.active = false; state.visible = false; this.emit(state, 'sleep'); }
        return plugin;
      },
      wake: (key = owner.key) => {
        const state = find(key);
        if (state?.started && !state.active) { state.active = true; state.visible = true; this.emit(state, 'wake'); }
        return plugin;
      },
      resume: (key = owner.key) => {
        const state = find(key);
        if (state?.started && !state.active) { state.active = true; this.emit(state, 'resume'); }
        return plugin;
      },
      setVisible: (visible: boolean, key = owner.key) => { const state = find(key); if (state) state.visible = visible; return plugin; },
      stop: (key = owner.key) => { this.operations.push(() => { const state = find(key); if (state) this.stop(state); }); return plugin; },
      bringToTop: (key = owner.key) => {
        if (find(key)) { this.sceneOrder.splice(this.sceneOrder.indexOf(key), 1); this.sceneOrder.push(key); }
        return plugin;
      },
      restart: (next: Data = this.data) => {
        if (owner === this.room) this.next = next;
        else this.operations.push(() => this.start(owner, next));
        return plugin;
      },
      start: (key: string, data: unknown = {}) => {
        this.launched.push(key);
        this.operations.push(() => { const state = find(key); if (state) { this.stop(owner); this.start(state, data); } });
        return plugin;
      },
    };
    return plugin;
  }

  private attach(state: SceneState): void {
    state.objects = [];
    state.timers = [];
    state.elapsed = 0;
    state.started = true;
    state.active = true;
    state.visible = true;
    const after = (delay: number, call: () => void): object => {
      const timer = { at: state.elapsed + delay, call };
      state.timers.push(timer);
      return { remove: () => { state.timers = state.timers.filter((other) => other !== timer); } };
    };
    const events = {
      on: (event: string, handler: Handler, context?: unknown) => { state.listeners.set(event, [...(state.listeners.get(event) ?? []), { handler, context, once: false }]); return events; },
      once: (event: string, handler: Handler, context?: unknown) => { state.listeners.set(event, [...(state.listeners.get(event) ?? []), { handler, context, once: true }]); return events; },
      off: (event: string, handler?: Handler) => { state.listeners.set(event, (state.listeners.get(event) ?? []).filter((listener) => handler !== undefined && listener.handler !== handler)); return events; },
      emit: (event: string, ...args: unknown[]) => { this.emit(state, event, ...args); return events; },
    };
    const size = this.scale;
    Object.assign(state.instance, {
      registry: { get: (key: string) => this.registry.get(key), has: (key: string) => this.registry.has(key), set: (key: string, value: unknown) => this.registry.set(key, value) },
      scale: chain({ get width() { return size.width; }, get height() { return size.height; },
        on: (event: string, handler: Handler, context?: unknown) => { if (event === 'resize') state.resizing.push({ handler, context }); },
        off: (_event: string, handler: Handler) => { state.resizing = state.resizing.filter((listener) => listener.handler !== handler); },
      }),
      events,
      add: chain({
        image: (x: number, y: number, key: string) => { const size = this.textures.get(key); return this.draw('image', { x, y, key, displayWidth: size?.width ?? 1, displayHeight: size?.height ?? 1 }, state); },
        circle: (x = 0, y = 0, radius = 128) => this.draw('circle', { x, y, displayWidth: radius * 2, displayHeight: radius * 2 }, state),
        rectangle: (x = 0, y = 0, displayWidth = 1, displayHeight = 1) => this.draw('rectangle', { x, y, displayWidth, displayHeight }, state),
        triangle: (x = 0, y = 0) => this.draw('triangle', { x, y }, state), graphics: () => this.draw('graphics', {}, state),
        text: (x: number, y: number, text: string | number, style?: { readonly fontSize?: string | number }) => {
          const fontSize = Number.parseFloat(String(style?.fontSize ?? 16));
          return this.draw('text', { x, y, text: String(text), originX: 0, originY: 0, fontSize, displayWidth: String(text).length * fontSize * 0.6, displayHeight: fontSize * 1.2 }, state);
        },
      }),
      load: chain({ svg: (key: string, url: string, size?: { readonly width?: number; readonly height?: number }) => this.textures.set(key, { url, width: size?.width ?? 1, height: size?.height ?? 1 }), audio: () => undefined }),
      cache: { audio: { exists: () => false, has: () => false } },
      sound: chain({ play: () => false }), input: chain({}), tweens: chain({}),
      time: chain({ delayedCall: after, addEvent: ({ delay, callback }: { readonly delay: number; readonly callback: () => void }) => after(delay, callback) }),
      textures: { exists: (key: string) => this.textures.has(key) },
      scene: this.plugin(state),
    });
  }

  get paused(): boolean { return !this.room.active; }

  shown(): readonly Shown[] {
    this.flush();
    return this.sceneOrder.flatMap((key) => {
      const state = this.scenes.get(key);
      return state?.started && state.visible ? state.objects.filter((object) => object.visible && object.alpha > 0).sort((a, b) => a.depth - b.depth) : [];
    });
  }
  texts(): string { return this.shown().filter(({ kind }) => kind === 'text').map(({ text }) => text).join('\n'); }

  canTap(pattern: RegExp): boolean {
    return this.shown().some((label) => {
      if (label.kind !== 'text' || !pattern.test(label.text)) return false;
      const box = boxOf(label);
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      return this.shown().some((target) => {
        if (!target.interactive || target.kind !== 'rectangle') return false;
        const hit = boxOf(target);
        return x >= hit.left && x <= hit.left + hit.width && y >= hit.top && y <= hit.top + hit.height;
      });
    });
  }

  run(ms: number): void {
    for (let passed = 0; passed < ms; passed += 20) {
      this.flush();
      this.elapsed += 20;
      for (const state of [...this.scenes.values()]) {
        if (!state.started || !state.active) continue;
        state.elapsed += 20;
        const due = state.timers.filter((timer) => timer.at <= state.elapsed);
        state.timers = state.timers.filter((timer) => !due.includes(timer));
        for (const timer of due) timer.call();
        state.instance.update?.(this.elapsed, 20);
      }
      if (this.next) {
        const next = this.next;
        this.next = undefined;
        this.stop(this.room);
        this.data = next;
        this.opened.push(next.room);
        this.open();
      }
      this.flush();
    }
  }

  until(reached: () => boolean): void {
    for (let ms = 0; ms < 15_000 && !reached(); ms += 100) this.run(100);
    expect(reached(), 'the requested school state must become observable').toBe(true);
  }

  private fire(x: number, y: number, event: string): void {
    const target = this.shown().filter((object) => {
      if (!object.interactive) return false;
      if (object.hitTest !== undefined) return object.hitTest({ x, y });
      if (object.kind === 'circle') return Math.hypot(x - object.x, y - object.y) <= object.displayWidth / 2;
      const box = boxOf(object);
      return x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;
    }).at(-1);
    for (const listener of target?.listeners.filter((listener) => listener.event === event) ?? []) listener.handler.call(listener.context, FINGER);
  }

  tapPoint({ x, y }: { readonly x: number; readonly y: number }): void { this.fire(x, y, 'pointerdown'); this.fire(x, y, 'pointerup'); this.fire(x, y, 'pointerout'); this.flush(); }

  tap(pattern: RegExp): void {
    const label = this.shown().find((shown) => shown.kind === 'text' && pattern.test(shown.text));
    assert(label !== undefined, `school command ${pattern} must exist`);
    const box = boxOf(label);
    this.tapPoint({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  }

  handAt(part: Parameters<typeof handPlace>[0]): { readonly x: number; readonly y: number } {
    const player = this.registry.get(CHARACTER_REGISTRY_KEY) as Character;
    const shown = this.shown();
    const portals = this.data.room === 'school98' && part === 'leftDoor'
      ? shown.filter(object => object.kind !== 'image' || object.interactive) : shown;
    const box = portalBox(this.data.room, part, portals, player.homeStop ?? 'varketili');
    if (box !== undefined) return portalHand(box, this.shown()) ?? portalCenter(box);
    // a shown hand can have moved off the attack and defense buttons
    const hand = shown.find(({ kind, interactive, name }) => kind === 'circle' && interactive && name === handButtonName(part));
    return hand === undefined ? handPlace(part, this.scale.width, this.scale.height) : { x: hand.x, y: hand.y };
  }

  walkTo(part: Parameters<typeof handPlace>[0]): void {
    for (let step = 0; step < 2_000; step += 1) {
      const goal = this.handAt(part);
      const body = this.shown().find((object) => [GIRL.key, GIRL_MOVING_FRONT.key, GIRL_MOVING_SIDE.key].includes(object.key.replace(/^room-/, '')));
      assert(body !== undefined, 'the player body must exist');
      const middle = body.x + (0.5 - body.originX) * body.displayWidth;
      if (this.shown().some((object) => object.kind === 'circle' && object.interactive && Math.hypot(object.x - goal.x, object.y - goal.y) <= 0.5)) return;
      const button = buttonLayout(this.scale.width, this.scale.height)[goal.x < middle ? 'left' : 'right'];
      this.fire(button.x, button.y, 'pointerdown');
      this.run(40);
      this.fire(button.x, button.y, 'pointerup');
      this.fire(button.x, button.y, 'pointerout');
    }
    expect.fail(`${this.data.room}: ${part} must become reachable`);
  }

  use(part: Parameters<typeof handPlace>[0]): void {
    this.walkTo(part);
    this.tapPoint(this.handAt(part));
    this.run(1_000);
  }

  retreat(part: Parameters<typeof handPlace>[0]): void {
    this.walkTo(part);
    const body = this.shown().find((object) => [GIRL.key, GIRL_MOVING_FRONT.key, GIRL_MOVING_SIDE.key].includes(object.key.replace(/^room-/, '')));
    assert(body !== undefined, 'the player body must exist');
    const direction = body.x + (0.5 - body.originX) * body.displayWidth < this.handAt(part).x ? 'left' : 'right';
    for (let frame = 0; frame < 500; frame += 1) {
      const point = this.handAt(part);
      if (!this.shown().some((object) => object.kind === 'circle' && object.interactive && Math.hypot(object.x - point.x, object.y - point.y) <= 0.5)) {
        expect(point.x > 0 && point.x < this.scale.width && point.y > 0 && point.y < this.scale.height, 'the distant school aperture stays visible').toBe(true);
        return;
      }
      const button = buttonLayout(this.scale.width, this.scale.height)[direction];
      this.fire(button.x, button.y, 'pointerdown');
      this.run(20);
      this.fire(button.x, button.y, 'pointerup');
      this.fire(button.x, button.y, 'pointerout');
    }
    expect.fail('the school hand must disappear outside reach');
  }

  resume(player: Partial<Character> = {}): void {
    const current: unknown = this.registry.get(CHARACTER_REGISTRY_KEY);
    assert(current !== undefined && typeof current === 'object');
    this.registry.set(CHARACTER_REGISTRY_KEY, { ...current, ...player });
    this.room.active = true;
    this.room.visible = true;
    this.emit(this.room, 'wake');
    this.flush();
  }

  resize(size: { readonly width: number; readonly height: number }): void {
    Object.assign(this.scale, size);
    for (const state of this.scenes.values()) {
      for (const { handler, context } of [...state.resizing]) handler.call(context, { ...size });
    }
    this.flush();
  }
}

export function englishDevice(): void {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
}

type Game = SchoolGame | ReturnType<typeof openCombinedGame> | ReturnType<typeof comeInWithSettings>;

export function schoolWords(game: Game): string {
  if ('words' in game && 'controlsUsed' in game) return game.words().join('\n');
  const words = game.texts();
  return typeof words === 'string' ? words : words.join('\n');
}

export function schoolClick(game: Game, words: string): void {
  if ('controlsUsed' in game) game.text(words);
  else if ('bodies' in game) game.words(words);
  else game.tap(new RegExp(`^${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
}

export function approachSchool(game: Game, object: SchoolObject): void {
  const size = 'scale' in game ? game.scale : game.window;
  const box = schoolRoomBoxes(size.width, size.height)[object];
  const x = box.x + box.width / 2;
  for (let step = 0; step < 400; step += 1) {
    const body = game.shown().find((node) => node.kind === 'image' && /^room-(girl|boy)(-moving-(front|side))?$/.test(node.key));
    assert(body !== undefined, 'a school approach needs the actual rendered player');
    const middle = body.x + (0.5 - body.originX) * body.displayWidth;
    if (Math.abs(x - middle) < Math.max(12, 60 * Math.min(size.width / 800, size.height / 600))) return;
    const direction = x < middle ? 'left' : 'right';
    if ('holdKey' in game) game.holdKey(direction === 'left' ? 'ArrowLeft' : 'ArrowRight', 40);
    else if ('holdButton' in game) game.holdButton(direction, 40);
    else {
      const point = buttonLayout(size.width, size.height)[direction];
      const button = game.shown().find((node) => node.kind === 'circle' && node.interactive && node.x === point.x && node.y === point.y);
      assert(button !== undefined, 'the school approach uses an enabled movement button');
      const finger = { id: 1, pointerId: 11 };
      for (const event of ['pointerdown', 'pointerup'] as const) {
        for (const listener of button.listeners.filter((listener) => listener.event === event)) {
          listener.handler.call(listener.context, finger);
        }
        if (event === 'pointerdown') game.run(40);
      }
    }
  }
  const body = game.shown().find((node) => node.kind === 'image' && /^room-(girl|boy)(-moving-(front|side))?$/.test(node.key));
  expect.fail(`the player must reach the school ${object}: target=${x}, body=${body === undefined ? 'absent' : body.x + (0.5 - body.originX) * body.displayWidth}, words=${schoolWords(game)}`);
}

export function useSchool(game: Game, object: SchoolObject): void {
  approachSchool(game, object);
  const words = object === 'teacher' ? TEXTS.en.school.teacher : object === 'counter' ? TEXTS.en.school.takeSnack
    : object === 'seat' ? TEXTS.en.school.sit : object === 'sink' ? TEXTS.en.school.washHands : TEXTS.en.school.areas[object];
  schoolClick(game, words);
  game.run(600);
}

export function startSchoolDrill(game: Game, index = 0): void {
  useSchool(game, 'teacher');
  expect(schoolWords(game)).toContain(TEXTS.en.school.activities[index]?.question);
  schoolClick(game, ['Frame', 'Hip escape', 'Bridge', 'Hip switch', 'Technical stand-up'][index] ?? expect.fail('only five questions exist'));
  schoolClick(game, TEXTS.en.school.continue);
}

type Node = {
  kind: string; text: string; x: number; y: number; displayWidth: number; displayHeight: number;
  visible: boolean; interactive: boolean; originX: number; originY: number; depth: number;
  listeners: Map<string, (() => void)[]>;
};
const VISIT_PLAYER = { gender: 'girl', name: 'Test pupil', age: 30, belt: 'white', floor: 3, kimono: 'black', pet: 'none' } as const;

export function visitFixture(options: Partial<SchoolVisitParams> = {}, registry = new Map<string, unknown>(), initialTime?: SchoolTime) {
  const nodes: Node[] = [];
  const scale = { width: 1180, height: 820 };
  const clock = {
    snapshot: initialTime ?? { totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' } as SchoolTime,
    totalMs: vi.fn(() => 480_000),
    worldTime: () => ({ ...clock.snapshot }),
    run: vi.fn(), setPace: vi.fn(), setPaused: vi.fn(), nap: vi.fn(), fallAsleep: vi.fn(), applySession: vi.fn(),
  };
  if (!registry.has(GAME_CLOCK_KEY)) registry.set(GAME_CLOCK_KEY, clock);
  const draw = (kind: string, x = 0, y = 0, text = ''): object => {
    const node: Node = { kind, text, x, y, displayWidth: 100, displayHeight: 44, visible: true, interactive: false,
      originX: 0.5, originY: 0.5, depth: 0, listeners: new Map() };
    const set = (values: Partial<Node>): object => { Object.assign(node, values); return self; };
    const self: object = new Proxy(Object.assign(node, {
      setPosition: (x: number, y: number) => set({ x, y }),
      setOrigin: (originX: number, originY = originX) => set({ originX, originY }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setVisible: (visible: boolean) => set({ visible }), setDepth: (depth: number) => set({ depth }),
      setText: (text: string) => set({ text }), setInteractive: () => set({ interactive: true }),
      disableInteractive: () => set({ interactive: false }), destroy: () => set({ visible: false, interactive: false }),
      on: (event: string, call: () => void) => { node.listeners.set(event, [...(node.listeners.get(event) ?? []), call]); return self; },
    }), { get: (target, key) => key === 'width' ? node.displayWidth : key in target || key === 'then' ? Reflect.get(target, key) : () => self });
    nodes.push(node);
    return self;
  };
  let inventory: Inventory = emptyInventory();
  const acquire = vi.fn((entry: InventoryEntry): boolean => {
    const result = takeItem(inventory, entry);
    inventory = result.inventory;
    if (result.outcome === 'full') showNotice('inventoryFull');
    if (result.outcome === 'busy') showNotice('inventoryBusy');
    return result.outcome === 'taken';
  });
  const areaChanges = vi.fn();
  const scene = {
    scale, registry,
    add: {
      text: (x: number, y: number, text: string) => draw('text', x, y, text),
      rectangle: (x: number, y: number) => draw('rectangle', x, y),
      image: (x: number, y: number) => draw('image', x, y), graphics: () => draw('graphics'),
    },
  } as unknown as Phaser.Scene;
  const visit = startSchoolVisit(scene, {
    language: 'en', player: () => VISIT_PLAYER, onStart: vi.fn(), near: () => true, acquire,
    itemBusy: () => inventory.using !== undefined, onAreaChange: areaChanges, ...options,
  });
  const pointerDownHandlers = (words: string): readonly (() => void)[] => {
    expect(words.trim().length, 'an interaction must have nonempty localized text').toBeGreaterThan(0);
    const label = nodes.find((node) => node.visible && node.kind === 'text' && node.text === words);
    expect(label, `the controller offers ${words}`).toBeDefined();
    if (label === undefined) return expect.fail(`the controller must offer ${words}`);
    const hit = nodes.filter((node) => node.visible && node.interactive
      && label.x >= node.x - node.originX * node.displayWidth && label.x <= node.x + (1 - node.originX) * node.displayWidth
      && label.y >= node.y - node.originY * node.displayHeight && label.y <= node.y + (1 - node.originY) * node.displayHeight)
      .sort((a, b) => a.depth - b.depth).at(-1);
    expect(hit, `${words} has an enabled action`).toBeDefined();
    const handlers = hit?.listeners.get('pointerdown') ?? [];
    expect(handlers.length, `${words} has a registered pointer action`).toBeGreaterThan(0);
    return [...handlers];
  };
  return {
    visit, registry, clock, scale, acquire, areaChanges,
    click: (words: string): void => { for (const handler of pointerDownHandlers(words)) handler(); },
    captureQueuedPointerDown: (words: string): (() => void) => {
      const handlers = pointerDownHandlers(words);
      return () => { for (const handler of handlers) handler(); };
    },
    words: () => nodes.filter((node) => node.visible && node.kind === 'text').map((node) => node.text).join('\n'),
    inventory: () => inventory,
    setInventory: (value: Inventory) => { inventory = value; },
  };
}

export function cafeGame() {
  const drawings: { readonly node: Phaser.GameObjects.Graphics; circles: { readonly x: number; readonly y: number; readonly radius: number }[] }[] = [];
  let scene: TrainingScene | undefined;
  const create = TrainingScene.prototype.create;
  const observe = vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, data) {
    scene = this;
    const graphics = this.add.graphics.bind(this.add);
    this.add.graphics = (options) => {
      const node = graphics(options), drawing = { node, circles: [] as { x: number; y: number; radius: number }[] };
      const fillCircle = node.fillCircle.bind(node), clear = node.clear.bind(node);
      Object.assign(node, {
        fillCircle: (x: number, y: number, radius: number) => { drawing.circles.push({ x, y, radius }); return fillCircle(x, y, radius); },
        clear: () => { drawing.circles = []; return clear(); },
      });
      drawings.push(drawing);
      return node;
    };
    create.call(this, data);
  });
  const game = openCombinedGame({ room: 'school98', from: 'avlabariStreet', schoolArea: 'cafe', kimonoOn: true });
  for (const [name, value] of Object.entries(game.device)) vi.stubGlobal(name, value);
  try { game.start(); } finally { observe.mockRestore(); }
  game.resize({ width: 320, height: 568 });
  game.run(20);
  return {
    ...game,
    hands: () => game.current() !== TRAINING_SCENE_KEY ? [] : drawings.filter(({ node }) => node.visible && node.depth === 2)
      .flatMap(({ node, circles }) => circles.map(circle => ({ ...circle, x: node.x + circle.x, y: node.y + circle.y }))),
    waterVisible: () => drawings.some(({ node }) => node.visible && node.depth === 0.5),
    stop: () => { scene?.scene.stop(TRAINING_SCENE_KEY); },
  };
}

export function standAtSchoolObject(game: ReturnType<typeof cafeGame>, object: SchoolObject, precision = 0.1): void {
  const box = schoolRoomBoxes(game.window.width, game.window.height)[object];
  const margin = game.body().displayWidth * 0.3;
  const wanted = Math.max(margin, Math.min(game.window.width - margin, box.x + box.width / 2));
  for (let step = 0; step < 800; step += 1) {
    const body = game.body(), middle = body.x + (0.5 - body.originX) * body.displayWidth;
    if (Math.abs(middle - wanted) <= precision) return;
    game.holdKey(middle < wanted ? 'ArrowRight' : 'ArrowLeft', Math.abs(middle - wanted) < 3 ? 1 : 20);
  }
  expect.fail(`the real player must reach the school ${object} center`);
}

export function actionBounds(game: ReturnType<typeof cafeGame>, words: string) {
  const label = game.shown().find(node => node.kind === 'text' && node.text === words);
  assert(label !== undefined, `the real ${words} label exists`);
  const hit = game.shown().filter(node => node.kind === 'rectangle' && node.interactive && node.x === label.x && node.y === label.y).at(-1);
  assert(hit !== undefined, `the real ${words} pointer target exists`);
  return { left: hit.x - hit.originX * hit.displayWidth, top: hit.y - hit.originY * hit.displayHeight,
    width: hit.displayWidth, height: hit.displayHeight };
}
