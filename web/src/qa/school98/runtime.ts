import { assert, expect, vi } from 'vitest';

import { GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE } from '../../assets';
import { CHARACTER_REGISTRY_KEY, type Character } from '../../character';
import { GameClock, GAME_CLOCK_KEY } from '../../game-clock';
import { type Meeting, MEETING_KEY } from '../../meet/meeting';
import { type SchoolTime } from '../../school-day';
import { buttonLayout, handPlace, TrainingScene } from '../../scenes/training';
import { boxOf, type Shown } from '../club-entrance/fake-game';

type Handler = (...args: unknown[]) => void;
type Data = NonNullable<Parameters<TrainingScene['create']>[0]>;
type Texture = { readonly url: string; readonly width: number; readonly height: number };
const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none', homeStop: 'varketili' };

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
  paused = false;
  private objects: Shown[] = [];
  private readonly textures = new Map<string, Texture>();
  private readonly listeners = new Map<string, Handler[]>();
  private readonly resizing: Handler[] = [];
  private timers: { readonly at: number; readonly call: () => void }[] = [];
  private next: Data | undefined;
  private elapsed = 0;

  constructor(public data: Data, readonly clock = new ControlledClock(), player: Partial<Character> = {}, meeting?: Meeting) {
    this.registry.set(CHARACTER_REGISTRY_KEY, { ...PLAYER, ...player });
    this.registry.set(GAME_CLOCK_KEY, clock);
    if (meeting) this.registry.set(MEETING_KEY, meeting);
    this.open();
  }

  private draw(kind: Shown['kind'], own: Partial<Shown>): object {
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
      setDepth: (depth: number) => set({ depth }), setInteractive: () => set({ interactive: true }),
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
    this.objects.push(shown);
    return self;
  }

  private open(): void {
    this.objects = [];
    this.timers = [];
    const after = (delay: number, call: () => void): object => {
      const timer = { at: this.elapsed + delay, call };
      this.timers.push(timer);
      return { remove: () => { this.timers = this.timers.filter((other) => other !== timer); } };
    };
    Object.assign(this.scene, {
      registry: { get: (key: string) => this.registry.get(key), has: (key: string) => this.registry.has(key), set: (key: string, value: unknown) => this.registry.set(key, value) },
      scale: chain({ ...this.scale, on: (_event: string, handler: Handler) => this.resizing.push(handler), off: () => undefined }),
      events: chain({
        on: (event: string, handler: Handler) => this.listeners.set(event, [...(this.listeners.get(event) ?? []), handler]),
        once: (event: string, handler: Handler) => this.listeners.set(event, [...(this.listeners.get(event) ?? []), handler]),
        off: (event: string, handler: Handler) => this.listeners.set(event, (this.listeners.get(event) ?? []).filter((other) => other !== handler)),
      }),
      add: chain({
        image: (x: number, y: number, key: string) => { const size = this.textures.get(key); return this.draw('image', { x, y, key, displayWidth: size?.width ?? 1, displayHeight: size?.height ?? 1 }); },
        circle: (x = 0, y = 0, radius = 128) => this.draw('circle', { x, y, displayWidth: radius * 2, displayHeight: radius * 2 }),
        rectangle: (x = 0, y = 0, displayWidth = 1, displayHeight = 1) => this.draw('rectangle', { x, y, displayWidth, displayHeight }),
        triangle: (x = 0, y = 0) => this.draw('triangle', { x, y }), graphics: () => this.draw('graphics', {}),
        text: (x: number, y: number, text: string | number, style?: { readonly fontSize?: string | number }) => {
          const fontSize = Number.parseFloat(String(style?.fontSize ?? 16));
          return this.draw('text', { x, y, text: String(text), originX: 0, originY: 0, fontSize, displayWidth: String(text).length * fontSize * 0.6, displayHeight: fontSize * 1.2 });
        },
      }),
      load: chain({ svg: (key: string, url: string, size?: { readonly width?: number; readonly height?: number }) => this.textures.set(key, { url, width: size?.width ?? 1, height: size?.height ?? 1 }), audio: () => undefined }),
      cache: { audio: { exists: () => false, has: () => false } },
      sound: chain({ play: () => false }), input: chain({}), tweens: chain({}),
      time: chain({ delayedCall: after, addEvent: ({ delay, callback }: { readonly delay: number; readonly callback: () => void }) => after(delay, callback) }),
      textures: { exists: (key: string) => this.textures.has(key) },
      scene: chain({ restart: (next: Data) => { this.next = next; }, launch: (key: string) => this.launched.push(key), pause: () => { this.paused = true; }, start: (key: string) => this.launched.push(key) }),
    });
    this.scene.preload();
    this.scene.create(this.data);
  }

  shown(): readonly Shown[] { return this.objects.filter((object) => object.visible && object.alpha > 0).sort((a, b) => a.depth - b.depth); }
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
      if (!this.paused) {
        this.elapsed += 20;
        const due = this.timers.filter((timer) => timer.at <= this.elapsed);
        this.timers = this.timers.filter((timer) => !due.includes(timer));
        for (const timer of due) timer.call();
        this.scene.update(this.elapsed, 20);
      }
      if (this.next) {
        const next = this.next;
        this.next = undefined;
        for (const handler of [...(this.listeners.get('shutdown') ?? [])]) handler();
        this.listeners.clear();
        this.resizing.length = 0;
        this.data = next;
        this.opened.push(next.room);
        this.open();
      }
    }
  }

  until(reached: () => boolean): void {
    for (let ms = 0; ms < 15_000 && !reached(); ms += 100) this.run(100);
    expect(reached(), 'the requested school state must become observable').toBe(true);
  }

  private fire(x: number, y: number, event: string): void {
    const target = this.shown().filter((object) => {
      if (!object.interactive) return false;
      if (object.kind === 'circle') return Math.hypot(x - object.x, y - object.y) <= object.displayWidth / 2;
      const box = boxOf(object);
      return x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;
    }).at(-1);
    for (const listener of target?.listeners.filter((listener) => listener.event === event) ?? []) listener.handler.call(listener.context, { id: 1, pointerId: 11 });
  }

  tapPoint({ x, y }: { readonly x: number; readonly y: number }): void { this.fire(x, y, 'pointerdown'); this.fire(x, y, 'pointerup'); this.fire(x, y, 'pointerout'); }

  tap(pattern: RegExp): void {
    const label = this.shown().find((shown) => shown.kind === 'text' && pattern.test(shown.text));
    assert(label !== undefined, `school command ${pattern} must exist`);
    const box = boxOf(label);
    this.tapPoint({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  }

  walkTo(part: Parameters<typeof handPlace>[0]): void {
    const goal = handPlace(part, this.scale.width, this.scale.height).x;
    for (let step = 0; step < 160; step += 1) {
      const body = this.shown().find((object) => [GIRL.key, GIRL_MOVING_FRONT.key, GIRL_MOVING_SIDE.key].includes(object.key.replace(/^room-/, '')));
      assert(body !== undefined, 'the player body must exist');
      const middle = body.x + (0.5 - body.originX) * body.displayWidth;
      if (Math.abs(goal - middle) <= 15) break;
      const button = buttonLayout(this.scale.width, this.scale.height)[goal < middle ? 'left' : 'right'];
      this.fire(button.x, button.y, 'pointerdown');
      this.run(40);
      this.fire(button.x, button.y, 'pointerup');
      this.fire(button.x, button.y, 'pointerout');
    }
  }

  use(part: Parameters<typeof handPlace>[0]): void {
    this.walkTo(part);
    this.tapPoint(handPlace(part, this.scale.width, this.scale.height));
    this.run(1_000);
  }

  resume(player: Partial<Character> = {}): void {
    const current: unknown = this.registry.get(CHARACTER_REGISTRY_KEY);
    assert(current !== undefined && typeof current === 'object');
    this.registry.set(CHARACTER_REGISTRY_KEY, { ...current, ...player });
    this.paused = false;
    for (const handler of [...(this.listeners.get('resume') ?? [])]) handler();
  }
}

export function englishDevice(): void {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
}
