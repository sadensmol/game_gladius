import { assert, expect, vi } from 'vitest';

import { GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE } from '../../assets';
import { CHARACTER_REGISTRY_KEY, type Character } from '../../character';
import { GameClock, GAME_CLOCK_KEY } from '../../game-clock';
import { type Meeting, MEETING_KEY } from '../../meet/meeting';
import { type SchoolTime } from '../../school-day';
import { TRAINING_SCENE_KEY } from '../../scenes/scene-keys';
import { buttonLayout, handPlace, TrainingScene } from '../../scenes/training';
import { boxOf, portalBox, portalCenter, portalHand, type Shown } from '../club-entrance/fake-game';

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
      setDepth: (depth: number) => set({ depth }),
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
    return box === undefined ? handPlace(part, this.scale.width, this.scale.height) : portalHand(box, this.shown()) ?? portalCenter(box);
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
